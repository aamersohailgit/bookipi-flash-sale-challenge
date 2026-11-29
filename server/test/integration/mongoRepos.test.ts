import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectMongo } from '../../src/infra/mongo/connection.js';
import { MongoOrderRepository } from '../../src/infra/mongo/MongoOrderRepository.js';
import { MongoSaleRepository } from '../../src/infra/mongo/MongoSaleRepository.js';
import { testEnv, uniqueSaleId } from '../helpers/env.js';

const orders = new MongoOrderRepository();
const sales = new MongoSaleRepository();

beforeAll(async () => {
  await connectMongo(testEnv.mongoUrl);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('MongoOrderRepository', () => {
  it('inserts once and reports DUPLICATE for the same buyer', async () => {
    const saleId = uniqueSaleId();
    const order = { saleId, userId: 'alice', phoneHash: 'ph:alice', securedAt: new Date() };

    expect(await orders.insertIdempotent(order)).toBe('INSERTED');
    expect(await orders.insertIdempotent(order)).toBe('DUPLICATE');
    expect(await orders.count(saleId)).toBe(1);
  });

  it('allows exactly one order when the same buyer is inserted 20× concurrently', async () => {
    const saleId = uniqueSaleId();
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        orders.insertIdempotent({
          saleId,
          userId: 'alice',
          phoneHash: 'ph:alice',
          securedAt: new Date(),
        }),
      ),
    );
    expect(results.filter((r) => r === 'INSERTED')).toHaveLength(1);
    expect(await orders.count(saleId)).toBe(1);
  });

  it('finds, lists and deletes orders by sale', async () => {
    const saleId = uniqueSaleId();
    await orders.insertIdempotent({
      saleId,
      userId: 'alice',
      phoneHash: 'ph:alice',
      securedAt: new Date(),
    });
    await orders.insertIdempotent({
      saleId,
      userId: 'bob',
      phoneHash: 'ph:bob',
      securedAt: new Date(),
    });

    expect((await orders.find(saleId, 'alice'))?.userId).toBe('alice');
    expect(await orders.find(saleId, 'carol')).toBeNull();
    expect((await orders.listBuyers(saleId)).map((b) => b.userId).sort()).toEqual(['alice', 'bob']);

    await orders.deleteAll(saleId);
    expect(await orders.count(saleId)).toBe(0);
  });
});

describe('MongoOrderRepository phone uniqueness', () => {
  it('rejects a second order with the same phone hash as DUPLICATE', async () => {
    const saleId = uniqueSaleId();
    expect(
      await orders.insertIdempotent({
        saleId,
        userId: 'a@demo.in',
        phoneHash: 'ph:1',
        securedAt: new Date(),
      }),
    ).toBe('INSERTED');
    expect(
      await orders.insertIdempotent({
        saleId,
        userId: 'b@demo.in',
        phoneHash: 'ph:1',
        securedAt: new Date(),
      }),
    ).toBe('DUPLICATE');
  });

  it('lists buyers with their phone hashes', async () => {
    const saleId = uniqueSaleId();
    await orders.insertIdempotent({
      saleId,
      userId: 'a@demo.in',
      phoneHash: 'ph:1',
      securedAt: new Date(),
    });
    expect(await orders.listBuyers(saleId)).toEqual([{ userId: 'a@demo.in', phoneHash: 'ph:1' }]);
  });
});

describe('MongoSaleRepository', () => {
  it('creates a sale once and never overwrites it with upsertIfAbsent', async () => {
    const saleId = uniqueSaleId();
    const original = {
      saleId,
      startsAt: new Date('2026-12-01T10:00:00Z'),
      endsAt: new Date('2026-12-01T11:00:00Z'),
      totalStock: 100,
    };

    expect(await sales.upsertIfAbsent(original)).toEqual(original);
    const second = await sales.upsertIfAbsent({ ...original, totalStock: 5 });

    expect(second.totalStock).toBe(100);
    expect((await sales.get(saleId))?.totalStock).toBe(100);
  });

  it('replace overwrites the config', async () => {
    const saleId = uniqueSaleId();
    const base = {
      saleId,
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 1000),
      totalStock: 1,
    };
    await sales.upsertIfAbsent(base);
    await sales.replace({ ...base, totalStock: 9 });
    expect((await sales.get(saleId))?.totalStock).toBe(9);
  });

  it('returns null for an unknown sale', async () => {
    expect(await sales.get(uniqueSaleId('missing'))).toBeNull();
  });
});
