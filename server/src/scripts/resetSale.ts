/**
 * Resets the sale to a clean state for demos and stress runs.
 * Usage: node dist/scripts/resetSale.js [--stock 100] [--start-in 5] [--duration 10]
 *   --start-in  seconds until the sale opens
 *   --duration  minutes the sale stays open
 */
import { parseArgs } from 'node:util';
import { bootstrap } from '../bootstrap.js';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';

const { values } = parseArgs({
  options: {
    stock: { type: 'string' },
    'start-in': { type: 'string', default: '5' },
    duration: { type: 'string', default: '10' },
  },
});

const logger = createLogger('reset');
const config = loadConfig();
const c = await bootstrap(config, logger);

const totalStock = Number(values.stock ?? config.SALE_STOCK);
const startsAt = new Date(Date.now() + Number(values['start-in']) * 1000);
const endsAt = new Date(startsAt.getTime() + Number(values.duration) * 60_000);
const sale = { saleId: config.SALE_ID, startsAt, endsAt, totalStock };

await c.queue.purge();
await c.dlq?.purge();
await c.orders.deleteAll(sale.saleId);
await c.sales.replace(sale);
await c.store.forceReset({ ...sale, stockLeft: totalStock, buyers: [] });

logger.info(
  {
    saleId: sale.saleId,
    totalStock,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  },
  'sale reset',
);
await c.shutdown();
