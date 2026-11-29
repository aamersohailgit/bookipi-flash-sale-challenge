/** Connection strings for integration tests (docker compose infra). Overridable in CI. */
export const testEnv = {
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  mongoUrl: process.env.MONGO_URL ?? 'mongodb://localhost:27017/flash_sale_test',
  sqsEndpoint: process.env.SQS_ENDPOINT ?? 'http://localhost:9324',
  sqsQueueUrl: process.env.SQS_QUEUE_URL ?? 'http://localhost:9324/000000000000/orders-queue',
  sqsDlqUrl: process.env.SQS_DLQ_URL ?? 'http://localhost:9324/000000000000/orders-dlq',
};

export function uniqueSaleId(prefix = 'test'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
