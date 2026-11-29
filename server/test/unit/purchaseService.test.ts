import { describe, expect, it } from 'vitest';
import { ServiceUnavailableError } from '../../src/services/errors.js';
import { PurchaseService } from '../../src/services/PurchaseService.js';
import { createWorld } from '../fakes/fixtures.js';

describe('PurchaseService', () => {
  it('publishes exactly one order message when a unit is secured', async () => {
    const world = await createWorld();
    const service = new PurchaseService(world);

    expect(await service.purchase('alice', 'ph:alice')).toBe('SECURED');
    expect(world.queue.published).toHaveLength(1);
    expect(world.queue.published[0]).toMatchObject({ saleId: world.saleId, userId: 'alice' });
  });

  it('marks the buyer as published so the reconciler never revokes a delivered order', async () => {
    const world = await createWorld();
    await new PurchaseService(world).purchase('alice', 'ph:alice');

    world.store.now += 10 * 60_000; // queue stalled for 10 minutes
    expect(await world.store.unclaimedBuyersOlderThan(world.saleId, 1_000)).toEqual([]);
  });

  it('never publishes for a rejected attempt', async () => {
    const world = await createWorld(1);
    const service = new PurchaseService(world);
    await service.purchase('alice', 'ph:alice');

    expect(await service.purchase('alice', 'ph:alice')).toBe('ALREADY_PURCHASED');
    expect(await service.purchase('bob', 'ph:bob')).toBe('SOLD_OUT');
    expect(world.queue.published).toHaveLength(1);
  });

  it('gives the unit back and reports unavailable when publishing fails', async () => {
    const world = await createWorld(1);
    world.queue.beforePublish = () => {
      throw new Error('SQS down');
    };
    const service = new PurchaseService(world);

    await expect(service.purchase('alice', 'ph:alice')).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect((await world.store.snapshot(world.saleId)).stockLeft).toBe(1);
    expect(await world.store.hasSecured(world.saleId, 'alice')).toBe(false);
  });

  it('keeps SECURED when the message landed and was claimed before compensation ran', async () => {
    const world = await createWorld(1);
    // Simulates an ambiguous send: the message was delivered and the worker claimed it,
    // but the SDK call still failed (e.g. response timeout).
    world.queue.beforePublish = (message) => {
      void world.store.claim(message.saleId, message.userId);
      throw new Error('timeout');
    };
    const service = new PurchaseService(world);

    expect(await service.purchase('alice', 'ph:alice')).toBe('SECURED');
    expect((await world.store.snapshot(world.saleId)).stockLeft).toBe(0);
  });
});
