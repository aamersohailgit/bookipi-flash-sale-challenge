import { afterAll, describe, expect, it } from 'vitest';
import { bootstrap, type Container } from '../../src/bootstrap.js';
import { loadConfig } from '../../src/config.js';
import { silentLogger } from '../fakes/fixtures.js';
import { testEnv, uniqueSaleId } from '../helpers/env.js';

let container: Container | undefined;

afterAll(async () => {
  await container?.shutdown();
});

describe('bootstrap', () => {
  it('seeds the sale and rebuilds inventory from persisted orders on a cold Redis', async () => {
    const saleId = uniqueSaleId('boot');
    const config = loadConfig({
      MONGO_URL: testEnv.mongoUrl,
      REDIS_URL: testEnv.redisUrl,
      SQS_ENDPOINT: testEnv.sqsEndpoint,
      SQS_QUEUE_URL: testEnv.sqsQueueUrl,
      SALE_ID: saleId,
      SALE_START: new Date(Date.now() - 60_000).toISOString(),
      SALE_END: new Date(Date.now() + 60_000).toISOString(),
      SALE_STOCK: '10',
      TOKEN_SECRET: 'test-secret-at-least-16',
    });

    // Pretend an order already exists in MongoDB but Redis has never seen this sale.
    container = await bootstrap(config, silentLogger);
    await container.orders.insertIdempotent({
      saleId,
      userId: 'carol',
      phoneHash: 'ph:carol',
      securedAt: new Date(),
    });
    await container.redis.del(
      `sale:{${saleId}}:meta`,
      `sale:{${saleId}}:stock`,
      `sale:{${saleId}}:buyers`,
      `sale:{${saleId}}:claimed`,
    );
    await container.initInventory();

    const snapshot = await container.store.snapshot(saleId);
    expect(snapshot.totalStock).toBe(10);
    expect(snapshot.stockLeft).toBe(9);
    expect(await container.store.tryPurchase(saleId, 'carol', 'ph:carol')).toBe(
      'ALREADY_PURCHASED',
    );
    await expect(container.health()).resolves.toBeUndefined();
  });
});
