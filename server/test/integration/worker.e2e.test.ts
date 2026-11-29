import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootstrap, type Container } from '../../src/bootstrap.js';
import { loadConfig } from '../../src/config.js';
import { PurchaseService } from '../../src/services/PurchaseService.js';
import { Reconciler } from '../../src/services/Reconciler.js';
import { OrderWorker } from '../../src/worker/OrderWorker.js';
import { silentLogger } from '../fakes/fixtures.js';
import { testEnv, uniqueSaleId } from '../helpers/env.js';

let c: Container;
const saleId = uniqueSaleId('e2e');

beforeAll(async () => {
  c = await bootstrap(
    loadConfig({
      MONGO_URL: testEnv.mongoUrl,
      REDIS_URL: testEnv.redisUrl,
      SQS_ENDPOINT: testEnv.sqsEndpoint,
      // Isolated queue: never shared with a running worker container.
      SQS_QUEUE_URL: testEnv.sqsQueueUrl.replace('orders-queue', 'orders-queue-e2e'),
      SALE_ID: saleId,
      SALE_START: new Date(Date.now() - 60_000).toISOString(),
      SALE_END: new Date(Date.now() + 60_000).toISOString(),
      SALE_STOCK: '3',
      TOKEN_SECRET: 'test-secret-at-least-16',
    }),
    silentLogger,
  );
  await c.queue.purge();
});

afterAll(async () => {
  await c.shutdown();
});

describe('purchase → SQS → worker → MongoDB (real infrastructure)', () => {
  it('persists exactly the secured orders', async () => {
    const deps = { ...c, saleId, logger: silentLogger };
    const purchases = new PurchaseService(deps);
    const results = await Promise.all(
      ['alice', 'bobby', 'carol', 'dave1', 'erin1'].map((u) => purchases.purchase(u, `ph:${u}`)),
    );
    expect(results.filter((r) => r === 'SECURED')).toHaveLength(3);

    const worker = new OrderWorker({
      ...deps,
      reconciler: new Reconciler({ ...deps, graceMs: 60_000 }),
      batchSize: 10,
      waitSeconds: 1,
      reconcileIntervalMs: 60_000,
    });
    for (let i = 0; i < 5 && (await c.orders.count(saleId)) < 3; i++) await worker.pollOnce();

    expect(await c.orders.count(saleId)).toBe(3);
    expect(await c.queue.depth()).toEqual({ visible: 0, inFlight: 0 });
  });
});
