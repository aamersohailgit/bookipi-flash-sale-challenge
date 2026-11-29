import { describe, expect, it } from 'vitest';
import { redriveDeadLetters } from '../../src/scripts/redrive.js';
import { InMemoryOrderQueue } from '../fakes/InMemoryOrderQueue.js';

describe('redriveDeadLetters', () => {
  it('moves every dead-lettered order back to the main queue and removes it from the DLQ', async () => {
    const dlq = new InMemoryOrderQueue();
    const main = new InMemoryOrderQueue();
    const orders = ['alice', 'bobby', 'carol'].map((userId) => ({
      saleId: 's1',
      userId,
      phoneHash: `ph:${userId}`,
      securedAt: new Date().toISOString(),
    }));
    for (const o of orders) await dlq.publish(o);

    expect(await redriveDeadLetters(dlq, main)).toBe(3);
    expect(main.published).toEqual(orders);
    expect(dlq.acked).toHaveLength(3);
    expect(await dlq.depth()).toEqual({ visible: 0, inFlight: 0 });
  });

  it('returns 0 when the dead-letter queue is empty', async () => {
    expect(await redriveDeadLetters(new InMemoryOrderQueue(), new InMemoryOrderQueue())).toBe(0);
  });
});
