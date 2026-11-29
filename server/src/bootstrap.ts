import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Config } from './config.js';
import { connectMongo, disconnectMongo, pingMongo } from './infra/mongo/connection.js';
import { MongoOrderRepository } from './infra/mongo/MongoOrderRepository.js';
import { MongoSaleRepository } from './infra/mongo/MongoSaleRepository.js';
import { createRedisClient } from './infra/redis/client.js';
import { RedisInventoryStore } from './infra/redis/RedisInventoryStore.js';
import { createSqsClient, SqsOrderQueue } from './infra/sqs/SqsOrderQueue.js';
import type { InventoryStore } from './ports/InventoryStore.js';
import type { OrderQueue } from './ports/OrderQueue.js';
import type { OrderRepository } from './ports/OrderRepository.js';
import type { SaleRepository } from './ports/SaleRepository.js';

export interface Container {
  config: Config;
  logger: Logger;
  redis: Redis;
  store: InventoryStore;
  queue: OrderQueue;
  /** Dead-letter queue, when configured (operational scripts only). */
  dlq: OrderQueue | null;
  orders: OrderRepository;
  sales: SaleRepository;
  /** Loads inventory into Redis from MongoDB if Redis does not have it yet. */
  initInventory(): Promise<void>;
  health(): Promise<void>;
  shutdown(): Promise<void>;
}

/** Composition root: the only place that knows which concrete adapters back each port. */
export async function bootstrap(
  config: Config,
  logger: Logger,
  opts: { longPollSeconds?: number } = {},
): Promise<Container> {
  await connectMongo(config.MONGO_URL);
  const redis = await createRedisClient(config.REDIS_URL);
  redis.on('error', (err: unknown) => logger.warn({ err }, 'redis connection error'));
  const sqs = createSqsClient({
    region: config.AWS_REGION,
    endpoint: config.SQS_ENDPOINT,
    longPollSeconds: opts.longPollSeconds,
  });

  const store = new RedisInventoryStore(redis);
  const queue = new SqsOrderQueue(sqs, config.SQS_QUEUE_URL);
  const dlq = config.SQS_DLQ_URL ? new SqsOrderQueue(sqs, config.SQS_DLQ_URL) : null;
  const orders = new MongoOrderRepository();
  const sales = new MongoSaleRepository();

  async function initInventory(): Promise<void> {
    const sale = await sales.upsertIfAbsent({
      saleId: config.SALE_ID,
      startsAt: config.SALE_START,
      endsAt: config.SALE_END,
      totalStock: config.SALE_STOCK,
    });
    // Rebuild only runs when Redis has no state for this sale (first boot, or data loss
    // despite AOF). It assumes the order queue is drained: secured-but-unpersisted orders
    // would be counted as available stock. Idempotent and safe across concurrent replicas.
    const buyers = await orders.listBuyers(sale.saleId);
    const result = await store.initSale({
      ...sale,
      stockLeft: sale.totalStock - buyers.length,
      buyers,
    });
    logger.info({ saleId: sale.saleId, result }, 'inventory initialized');
  }

  await initInventory();

  return {
    config,
    logger,
    redis,
    store,
    queue,
    dlq,
    orders,
    sales,
    initInventory,
    health: async () => {
      await Promise.all([store.ping(), pingMongo()]);
    },
    shutdown: async () => {
      sqs.destroy();
      await Promise.allSettled([redis.quit(), disconnectMongo()]);
    },
  };
}
