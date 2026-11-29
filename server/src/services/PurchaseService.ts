import type { Logger } from 'pino';
import type { PurchaseResult } from '../domain/sale.js';
import type { InventoryStore } from '../ports/InventoryStore.js';
import type { OrderQueue } from '../ports/OrderQueue.js';
import { ServiceUnavailableError } from './errors.js';

interface Deps {
  store: InventoryStore;
  queue: OrderQueue;
  saleId: string;
  logger: Logger;
}

export class PurchaseService {
  constructor(private readonly deps: Deps) {}

  /**
   * 1. Atomic gate in the inventory store decides the outcome.
   * 2. A secured unit is handed to the queue for durable persistence.
   * 3. If the hand-off fails, compensate — unless the worker already claimed it,
   *    which proves the message was delivered.
   */
  async purchase(userId: string, phoneHash: string): Promise<PurchaseResult> {
    const { store, queue, saleId, logger } = this.deps;
    const result = await store.tryPurchase(saleId, userId, phoneHash);
    if (result !== 'SECURED') return result;

    try {
      await queue.publish({ saleId, userId, phoneHash, securedAt: new Date().toISOString() });
    } catch (error) {
      const released = await store.release(saleId, userId);
      logger.warn({ err: error, userId, released }, 'order publish failed; compensated');
      if (released === 'CLAIMED') return 'SECURED';
      throw new ServiceUnavailableError(undefined, { cause: error });
    }

    // Best effort: if this marker is lost, the worker's claim still protects the order once
    // the message is received; only a queue stall longer than the reconcile grace could race.
    await store
      .markPublished(saleId, userId)
      .catch((err: unknown) => logger.warn({ err, userId }, 'failed to mark order published'));
    return 'SECURED';
  }
}
