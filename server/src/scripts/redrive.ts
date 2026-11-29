import type { OrderQueue } from '../ports/OrderQueue.js';

/**
 * Moves dead-lettered orders back to the main queue once the underlying problem is fixed.
 * Safe to re-run: the worker's claim and the unique index make reprocessing idempotent.
 */
export async function redriveDeadLetters(dlq: OrderQueue, main: OrderQueue): Promise<number> {
  let moved = 0;
  for (;;) {
    const batch = await dlq.receive(10, 1);
    if (batch.length === 0) return moved;
    for (const message of batch) {
      await main.publish(message.body);
      await dlq.ack(message.receiptHandle);
      moved += 1;
    }
  }
}
