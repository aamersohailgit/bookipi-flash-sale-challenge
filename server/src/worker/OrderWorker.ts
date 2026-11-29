import type { Logger } from 'pino';
import type { InventoryStore } from '../ports/InventoryStore.js';
import type { OrderQueue, ReceivedOrder } from '../ports/OrderQueue.js';
import type { OrderRepository } from '../ports/OrderRepository.js';
import type { Reconciler } from '../services/Reconciler.js';

export type HandleResult = 'PERSISTED' | 'DUPLICATE' | 'DROPPED';

interface Deps {
  queue: OrderQueue;
  store: InventoryStore;
  orders: OrderRepository;
  reconciler: Reconciler;
  logger: Logger;
  batchSize: number;
  waitSeconds: number;
  reconcileIntervalMs: number;
}

const ERROR_BACKOFF_MS = 1_000;

/**
 * SQS long-poll duration. Long polling cuts empty receives (cost); kept short enough that a
 * graceful shutdown finishes well inside the container's stop grace period.
 */
export const WORKER_WAIT_SECONDS = 5;

const RETRY_BASE_SECONDS = 30;
const RETRY_MAX_SECONDS = 300;

/** Exponential backoff (30 s, 60 s, 120 s … capped at 5 min) for transient failures. */
export function retryDelaySeconds(receiveCount: number): number {
  return Math.min(RETRY_BASE_SECONDS * 2 ** (receiveCount - 1), RETRY_MAX_SECONDS);
}

/**
 * Moves secured orders from the queue into MongoDB.
 * Delivery is at-least-once, so every step is idempotent; a message is acknowledged
 * only after its outcome is final. Failures are left on the queue (→ DLQ after max retries).
 */
export class OrderWorker {
  private running = false;
  private reconcileTimer: NodeJS.Timeout | undefined;
  private loopDone: Promise<void> = Promise.resolve();

  constructor(private readonly deps: Deps) {}

  async handle({ body, receiptHandle }: ReceivedOrder): Promise<HandleResult> {
    const { store, orders, queue, logger } = this.deps;

    // Claiming first makes a late compensation (release) impossible, so persisting is safe.
    if ((await store.claim(body.saleId, body.userId)) === 'NOT_A_BUYER') {
      logger.warn({ userId: body.userId }, 'unit was released before claim; dropping order');
      await queue.ack(receiptHandle);
      return 'DROPPED';
    }

    const result = await orders.insertIdempotent({
      saleId: body.saleId,
      userId: body.userId,
      phoneHash: body.phoneHash,
      securedAt: new Date(body.securedAt),
    });
    await queue.ack(receiptHandle);
    return result === 'INSERTED' ? 'PERSISTED' : 'DUPLICATE';
  }

  /** Receives one batch and handles each message independently. Returns messages received. */
  async pollOnce(): Promise<number> {
    const messages = await this.deps.queue.receive(this.deps.batchSize, this.deps.waitSeconds);
    const results = await Promise.allSettled(messages.map((m) => this.handle(m)));
    await Promise.all(
      results.map(async (r, i) => {
        const message = messages[i];
        if (r.status === 'fulfilled' || !message) return;
        // Back off instead of burning through redeliveries, so a long database outage
        // delays orders rather than sending them to the dead-letter queue.
        const delaySeconds = retryDelaySeconds(message.receiveCount);
        this.deps.logger.error(
          {
            err: r.reason,
            userId: message.body.userId,
            attempt: message.receiveCount,
            delaySeconds,
          },
          'order handling failed; will retry',
        );
        await this.deps.queue
          .retryLater(message.receiptHandle, delaySeconds)
          .catch((err: unknown) => this.deps.logger.warn({ err }, 'could not delay retry'));
      }),
    );
    return messages.length;
  }

  start(): void {
    this.running = true;
    this.reconcileTimer = setInterval(() => {
      this.deps.reconciler
        .run()
        .catch((err: unknown) => this.deps.logger.error({ err }, 'reconcile failed'));
    }, this.deps.reconcileIntervalMs);
    this.loopDone = this.loop();
  }

  /** Stops polling; resolves after the in-flight batch (at most one long-poll) completes. */
  async stop(): Promise<void> {
    this.running = false;
    clearInterval(this.reconcileTimer);
    await this.loopDone;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        await this.pollOnce();
      } catch (err) {
        this.deps.logger.error({ err }, 'queue receive failed; backing off');
        await new Promise((resolve) => setTimeout(resolve, ERROR_BACKOFF_MS));
      }
    }
  }
}
