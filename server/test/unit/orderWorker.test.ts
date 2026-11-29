import { describe, expect, it } from 'vitest';
import { Reconciler } from '../../src/services/Reconciler.js';
import { OrderWorker } from '../../src/worker/OrderWorker.js';
import { createWorld } from '../fakes/fixtures.js';

async function setup() {
  const world = await createWorld(5);
  const reconciler = new Reconciler({ ...world, graceMs: 1_000 });
  const worker = new OrderWorker({
    ...world,
    reconciler,
    batchSize: 10,
    waitSeconds: 0,
    reconcileIntervalMs: 60_000,
  });
  return { world, worker };
}

const message = (saleId: string, userId: string, receiveCount = 1) => ({
  body: { saleId, userId, phoneHash: `ph:${userId}`, securedAt: new Date().toISOString() },
  receiptHandle: `rh-${userId}`,
  receiveCount,
});

describe('OrderWorker.handle', () => {
  it('claims, persists and acknowledges a secured order', async () => {
    const { world, worker } = await setup();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');

    expect(await worker.handle(message(world.saleId, 'alice'))).toBe('PERSISTED');
    expect(await world.orders.count(world.saleId)).toBe(1);
    expect(world.queue.acked).toEqual(['rh-alice']);
    expect(await world.store.release(world.saleId, 'alice')).toBe('CLAIMED');
  });

  it('acknowledges a redelivered message without creating a second order', async () => {
    const { world, worker } = await setup();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    await worker.handle(message(world.saleId, 'alice'));

    expect(await worker.handle(message(world.saleId, 'alice'))).toBe('DUPLICATE');
    expect(await world.orders.count(world.saleId)).toBe(1);
    expect(world.queue.acked).toHaveLength(2);
  });

  it('drops a message whose unit was already given back (no oversell)', async () => {
    const { world, worker } = await setup();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    await world.store.release(world.saleId, 'alice'); // API compensated after an ambiguous send

    expect(await worker.handle(message(world.saleId, 'alice'))).toBe('DROPPED');
    expect(await world.orders.count(world.saleId)).toBe(0);
    expect(world.queue.acked).toEqual(['rh-alice']);
  });

  it('does not acknowledge when persisting fails, so the queue redelivers it', async () => {
    const { world, worker } = await setup();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    world.orders.failNext = new Error('mongo down');

    await expect(worker.handle(message(world.saleId, 'alice'))).rejects.toThrow('mongo down');
    expect(world.queue.acked).toEqual([]);
  });
});

describe('OrderWorker retry backoff (database outage)', () => {
  it.each([
    [1, 30],
    [2, 60],
    [4, 240],
    [10, 300],
  ])('on attempt %i a failed message is retried after %is', async (receiveCount, delay) => {
    const { world, worker } = await setup();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    world.orders.failNext = new Error('mongo down');
    await world.queue.publish(message(world.saleId, 'alice').body);
    world.queue.nextReceiveCount = receiveCount;

    await worker.pollOnce();

    expect(world.queue.retried).toEqual([{ receiptHandle: 'alice-0', delaySeconds: delay }]);
    expect(world.queue.acked).toEqual([]);
  });
});

describe('OrderWorker.pollOnce', () => {
  it('processes a batch and keeps going when one message fails', async () => {
    const { world, worker } = await setup();
    for (const u of ['alice', 'bobby', 'carol']) {
      await world.store.tryPurchase(world.saleId, u, `ph:${u}`);
      await world.queue.publish({
        saleId: world.saleId,
        userId: u,
        phoneHash: `ph:${u}`,
        securedAt: new Date().toISOString(),
      });
    }
    world.orders.failNext = new Error('transient');

    expect(await worker.pollOnce()).toBe(3);
    expect(await world.orders.count(world.saleId)).toBe(2);
  });
});

describe('OrderWorker lifecycle', () => {
  it('stop() resolves once the polling loop has exited', async () => {
    const { world, worker } = await setup();
    worker.start();
    const stopped = worker.stop();
    expect(stopped).toBeInstanceOf(Promise);
    await stopped;

    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    await world.queue.publish({
      saleId: world.saleId,
      userId: 'alice',
      phoneHash: 'ph:alice',
      securedAt: new Date().toISOString(),
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await world.orders.count(world.saleId)).toBe(0);
  });
});
