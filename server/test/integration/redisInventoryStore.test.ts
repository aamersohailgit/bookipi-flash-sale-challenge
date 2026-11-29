import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../src/infra/redis/client.js';
import { RedisInventoryStore } from '../../src/infra/redis/RedisInventoryStore.js';
import type { SaleInventoryState } from '../../src/ports/InventoryStore.js';
import { testEnv, uniqueSaleId } from '../helpers/env.js';

let redis: Redis;
let store: RedisInventoryStore;

beforeAll(async () => {
  redis = await createRedisClient(testEnv.redisUrl);
  store = new RedisInventoryStore(redis);
});

afterAll(async () => {
  await redis.quit();
});

async function redisNowMs(): Promise<number> {
  const [seconds, micros] = await redis.time();
  return Number(seconds) * 1000 + Math.floor(Number(micros) / 1000);
}

/** Creates a sale whose window is positioned relative to the Redis clock. */
async function seedSale(
  opts: {
    stock?: number;
    startOffsetMs?: number;
    endOffsetMs?: number;
    buyers?: Array<{ userId: string; phoneHash: string }>;
  } = {},
): Promise<SaleInventoryState> {
  const now = await redisNowMs();
  const state: SaleInventoryState = {
    saleId: uniqueSaleId(),
    startsAt: new Date(now + (opts.startOffsetMs ?? -60_000)),
    endsAt: new Date(now + (opts.endOffsetMs ?? 60_000)),
    totalStock: opts.stock ?? 10,
    stockLeft: opts.stock ?? 10,
    buyers: opts.buyers ?? [],
  };
  await store.forceReset(state);
  return state;
}

describe('RedisInventoryStore.tryPurchase', () => {
  it('returns NOT_STARTED before the window opens', async () => {
    const sale = await seedSale({ startOffsetMs: 60_000, endOffsetMs: 120_000 });
    expect(await store.tryPurchase(sale.saleId, 'alice', 'ph:alice')).toBe('NOT_STARTED');
  });

  it('returns ENDED once the window has closed', async () => {
    const sale = await seedSale({ startOffsetMs: -120_000, endOffsetMs: -1 });
    expect(await store.tryPurchase(sale.saleId, 'alice', 'ph:alice')).toBe('ENDED');
  });

  it('secures a unit and decrements stock', async () => {
    const sale = await seedSale({ stock: 2 });
    expect(await store.tryPurchase(sale.saleId, 'alice', 'ph:alice')).toBe('SECURED');
    const snap = await store.snapshot(sale.saleId);
    expect(snap.stockLeft).toBe(1);
    expect(await store.hasSecured(sale.saleId, 'alice')).toBe(true);
  });

  it('returns SOLD_OUT when no stock is left', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');
    expect(await store.tryPurchase(sale.saleId, 'bob', 'ph:bob')).toBe('SOLD_OUT');
  });

  it('returns ALREADY_PURCHASED for a repeat buyer, even after sell-out', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');
    expect(await store.tryPurchase(sale.saleId, 'alice', 'ph:alice')).toBe('ALREADY_PURCHASED');
  });

  it('never oversells: 500 concurrent buyers for 50 units → exactly 50 secured', async () => {
    const sale = await seedSale({ stock: 50 });
    const results = await Promise.all(
      Array.from({ length: 500 }, (_, i) =>
        store.tryPurchase(sale.saleId, `user-${i}`, `ph:user-${i}`),
      ),
    );
    expect(results.filter((r) => r === 'SECURED')).toHaveLength(50);
    expect(results.filter((r) => r === 'SOLD_OUT')).toHaveLength(450);
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(0);
  });

  it('enforces one per user: the same user 20× concurrently → exactly 1 secured', async () => {
    const sale = await seedSale({ stock: 10 });
    const results = await Promise.all(
      Array.from({ length: 20 }, () => store.tryPurchase(sale.saleId, 'alice', 'ph:alice')),
    );
    expect(results.filter((r) => r === 'SECURED')).toHaveLength(1);
    expect(results.filter((r) => r === 'ALREADY_PURCHASED')).toHaveLength(19);
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(9);
  });

  it('one per phone: a new email with an already-used phone is ALREADY_PURCHASED', async () => {
    const sale = await seedSale({ stock: 5 });
    expect(await store.tryPurchase(sale.saleId, 'rider.a@demo.in', 'ph:1')).toBe('SECURED');
    expect(await store.tryPurchase(sale.saleId, 'rider.a.alt@demo.in', 'ph:1')).toBe(
      'ALREADY_PURCHASED',
    );
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(4);
  });

  it('one per phone under concurrency: 20 emails sharing a phone → exactly 1 secured', async () => {
    const sale = await seedSale({ stock: 10 });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        store.tryPurchase(sale.saleId, `email-${i}`, 'ph:shared'),
      ),
    );
    expect(results.filter((r) => r === 'SECURED')).toHaveLength(1);
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(9);
  });

  it('throws when the sale was never initialized', async () => {
    await expect(store.tryPurchase(uniqueSaleId('missing'), 'alice', 'ph:alice')).rejects.toThrow(
      /not initialized/,
    );
  });
});

describe('RedisInventoryStore claim/release protocol', () => {
  it('release before claim gives the unit back and makes the later claim fail', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');

    expect(await store.release(sale.saleId, 'alice')).toBe('RELEASED');
    expect(await store.claim(sale.saleId, 'alice')).toBe('NOT_A_BUYER');
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(1);
    expect(await store.hasSecured(sale.saleId, 'alice')).toBe(false);
  });

  it('claim before release keeps the unit sold', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');

    expect(await store.claim(sale.saleId, 'alice')).toBe('CLAIMED');
    expect(await store.release(sale.saleId, 'alice')).toBe('CLAIMED');
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(0);
  });

  it('claim is idempotent', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');
    expect(await store.claim(sale.saleId, 'alice')).toBe('CLAIMED');
    expect(await store.claim(sale.saleId, 'alice')).toBe('CLAIMED');
  });

  it('release also frees the phone so the rider can try again', async () => {
    const sale = await seedSale({ stock: 1 });
    await store.tryPurchase(sale.saleId, 'rider.a@demo.in', 'ph:1');
    await store.release(sale.saleId, 'rider.a@demo.in');
    expect(await store.tryPurchase(sale.saleId, 'rider.a.alt@demo.in', 'ph:1')).toBe('SECURED');
  });

  it('release of a non-buyer changes nothing', async () => {
    const sale = await seedSale({ stock: 3 });
    expect(await store.release(sale.saleId, 'ghost')).toBe('NOT_A_BUYER');
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(3);
  });
});

describe('RedisInventoryStore.initSale', () => {
  it('initializes once and leaves existing state untouched on a second call', async () => {
    const sale = await seedSale({ stock: 5 });
    await redis.del(
      `sale:{${sale.saleId}}:meta`,
      `sale:{${sale.saleId}}:stock`,
      `sale:{${sale.saleId}}:buyers`,
      `sale:{${sale.saleId}}:claimed`,
    );

    expect(await store.initSale(sale)).toBe('INITIALIZED');
    await store.tryPurchase(sale.saleId, 'alice', 'ph:alice');
    expect(await store.initSale({ ...sale, stockLeft: 5 })).toBe('ALREADY_INITIALIZED');
    expect((await store.snapshot(sale.saleId)).stockLeft).toBe(4);
  });

  it('restores persisted buyers by phone too', async () => {
    const sale = await seedSale({ stock: 5, buyers: [{ userId: 'carol', phoneHash: 'ph:carol' }] });
    expect(await store.tryPurchase(sale.saleId, 'carol.alt', 'ph:carol')).toBe('ALREADY_PURCHASED');
  });

  it('restores persisted buyers as already purchased and claimed', async () => {
    const sale = await seedSale({ stock: 5, buyers: [{ userId: 'carol', phoneHash: 'ph:carol' }] });
    expect(await store.tryPurchase(sale.saleId, 'carol', 'ph:carol')).toBe('ALREADY_PURCHASED');
    expect(await store.release(sale.saleId, 'carol')).toBe('CLAIMED');
  });
});

describe('RedisInventoryStore.snapshot', () => {
  it('returns the sale window, stock and the Redis server time', async () => {
    const sale = await seedSale({ stock: 7 });
    const before = await redisNowMs();
    const snap = await store.snapshot(sale.saleId);

    expect(snap).toMatchObject({
      saleId: sale.saleId,
      startsAt: sale.startsAt,
      endsAt: sale.endsAt,
      totalStock: 7,
      stockLeft: 7,
    });
    expect(snap.serverTime.getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe('RedisInventoryStore.unclaimedBuyersOlderThan', () => {
  it('returns only unclaimed buyers older than the given age', async () => {
    const sale = await seedSale({ stock: 5 });
    await store.tryPurchase(sale.saleId, 'stale', 'ph:stale');
    await store.tryPurchase(sale.saleId, 'claimed', 'ph:claimed');
    await store.claim(sale.saleId, 'claimed');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await store.tryPurchase(sale.saleId, 'fresh', 'ph:fresh');

    expect(await store.unclaimedBuyersOlderThan(sale.saleId, 50)).toEqual(['stale']);
  });

  it('excludes buyers whose order was published but not yet received (slow queue)', async () => {
    const sale = await seedSale({ stock: 5 });
    await store.tryPurchase(sale.saleId, 'queued', 'ph:queued');
    await store.markPublished(sale.saleId, 'queued');
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(await store.unclaimedBuyersOlderThan(sale.saleId, 50)).toEqual([]);
  });

  it('forceReset clears published markers', async () => {
    const sale = await seedSale({ stock: 5 });
    await store.tryPurchase(sale.saleId, 'queued', 'ph:queued');
    await store.markPublished(sale.saleId, 'queued');
    await store.forceReset({ ...sale, buyers: [] });
    expect(await redis.scard(`sale:{${sale.saleId}}:published`)).toBe(0);
  });
});
