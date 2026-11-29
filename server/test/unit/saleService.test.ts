import { describe, expect, it } from 'vitest';
import { SaleService } from '../../src/services/SaleService.js';
import { createWorld } from '../fakes/fixtures.js';

describe('SaleService', () => {
  it('reports the sale snapshot with its computed status', async () => {
    const world = await createWorld(3);
    const service = new SaleService(world);

    const status = await service.status();
    expect(status).toMatchObject({ saleId: world.saleId, status: 'ACTIVE', stockLeft: 3 });
  });

  it('reports SOLD_OUT once stock is gone', async () => {
    const world = await createWorld(1);
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    expect((await new SaleService(world).status()).status).toBe('SOLD_OUT');
  });

  it('reports NONE for a user who has not purchased', async () => {
    const world = await createWorld();
    expect(await new SaleService(world).userPurchase('alice')).toEqual({
      userId: 'alice',
      status: 'NONE',
    });
  });

  it('reports PENDING for a secured purchase not yet persisted', async () => {
    const world = await createWorld();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    expect((await new SaleService(world).userPurchase('alice')).status).toBe('PENDING');
  });

  it('reports CONFIRMED once the order is persisted', async () => {
    const world = await createWorld();
    await world.store.tryPurchase(world.saleId, 'alice', 'ph:alice');
    await world.orders.insertIdempotent({
      saleId: world.saleId,
      userId: 'alice',
      phoneHash: 'ph:alice',
      securedAt: new Date(),
    });
    expect((await new SaleService(world).userPurchase('alice')).status).toBe('CONFIRMED');
  });

  it('answers NONE from Redis alone for non-buyers, without touching MongoDB', async () => {
    const world = await createWorld();
    world.orders.find = async () => {
      throw new Error('mongo down');
    };
    expect((await new SaleService(world).userPurchase('alice')).status).toBe('NONE');
  });
});
