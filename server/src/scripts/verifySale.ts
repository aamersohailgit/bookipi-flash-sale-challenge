/**
 * Waits for the order queue to drain, then checks the sale's invariants.
 * Exits 1 if any check fails, so it can gate a stress run in CI.
 */
import { bootstrap } from '../bootstrap.js';
import { loadConfig } from '../config.js';
import { keysFor } from '../infra/redis/RedisInventoryStore.js';
import { createLogger } from '../logger.js';
import type { OrderQueue } from '../ports/OrderQueue.js';
import { checkSaleIntegrity } from './integrity.js';

const DRAIN_TIMEOUT_MS = 60_000;

const logger = createLogger('verify');
const config = loadConfig();
const c = await bootstrap(config, logger);

async function queueDepth(queue: OrderQueue): Promise<number> {
  const { visible, inFlight } = await queue.depth();
  return visible + inFlight;
}

const deadline = Date.now() + DRAIN_TIMEOUT_MS;
while ((await queueDepth(c.queue)) > 0 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const snapshot = await c.store.snapshot(config.SALE_ID);
const buyers = await c.orders.listBuyers(config.SALE_ID);
const checks = checkSaleIntegrity({
  totalStock: snapshot.totalStock,
  stockLeft: snapshot.stockLeft,
  orders: await c.orders.count(config.SALE_ID),
  distinctBuyers: new Set(buyers.map((b) => b.userId)).size,
  distinctPhones: new Set(buyers.map((b) => b.phoneHash)).size,
  redisBuyers: await c.redis.hlen(keysFor(config.SALE_ID).buyers),
  queueDepth: await queueDepth(c.queue),
  dlqDepth: c.dlq ? await queueDepth(c.dlq) : 0,
});

console.log(`\nSale integrity — ${config.SALE_ID}`);
console.table(
  checks.map((ch) => ({ check: ch.name, result: ch.ok ? 'PASS' : 'FAIL', detail: ch.detail })),
);

await c.shutdown();
process.exit(checks.every((ch) => ch.ok) ? 0 : 1);
