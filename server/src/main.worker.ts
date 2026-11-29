import { bootstrap } from './bootstrap.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { Reconciler } from './services/Reconciler.js';
import { onShutdownSignal } from './shutdown.js';
import { OrderWorker, WORKER_WAIT_SECONDS } from './worker/OrderWorker.js';

const logger = createLogger('worker');
const config = loadConfig();
const c = await bootstrap(config, logger, { longPollSeconds: WORKER_WAIT_SECONDS });
const deps = { store: c.store, queue: c.queue, orders: c.orders, saleId: config.SALE_ID, logger };

const worker = new OrderWorker({
  ...deps,
  reconciler: new Reconciler({ ...deps, graceMs: config.RECONCILE_GRACE_MS }),
  batchSize: 10,
  waitSeconds: WORKER_WAIT_SECONDS,
  reconcileIntervalMs: config.RECONCILE_INTERVAL_MS,
});

worker.start();
logger.info('worker started');

onShutdownSignal(logger, async () => {
  await worker.stop();
  await c.shutdown();
});
