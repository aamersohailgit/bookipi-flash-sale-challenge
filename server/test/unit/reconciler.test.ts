import { describe, expect, it } from 'vitest';
import { Reconciler } from '../../src/services/Reconciler.js';
import { createWorld } from '../fakes/fixtures.js';

const GRACE_MS = 1_000;

describe('Reconciler', () => {
  it('releases only stale, unclaimed buyers that have no persisted order', async () => {
    const world = await createWorld(5);
    await world.store.tryPurchase(world.saleId, 'lost', 'ph:lost'); // API crashed before publishing
    await world.store.tryPurchase(world.saleId, 'claimed', 'ph:claimed');
    await world.store.claim(world.saleId, 'claimed');
    await world.store.tryPurchase(world.saleId, 'persisted', 'ph:persisted');
    await world.orders.insertIdempotent({
      saleId: world.saleId,
      userId: 'persisted',
      phoneHash: 'ph:persisted',
      securedAt: new Date(),
    });
    world.store.now += GRACE_MS + 1;
    await world.store.tryPurchase(world.saleId, 'fresh', 'ph:fresh'); // still within grace period

    const result = await new Reconciler({ ...world, graceMs: GRACE_MS }).run();

    expect(result.released).toEqual(['lost']);
    expect(await world.store.hasSecured(world.saleId, 'lost')).toBe(false);
    expect((await world.store.snapshot(world.saleId)).stockLeft).toBe(2);
  });
});
