import { Redis } from 'ioredis';

/**
 * Fail fast instead of queueing: if Redis is unreachable or unresponsive, purchase requests
 * must error immediately (→ 503) rather than hang and pile up under flash-sale load.
 */
export async function createRedisClient(url: string): Promise<Redis> {
  const client = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2_000,
    // A hung (not dead) Redis must also fail fast. Every gate operation is O(1) and takes
    // well under a millisecond, so 500 ms only trips when Redis is genuinely unresponsive.
    commandTimeout: 500,
  });
  await client.connect();
  return client;
}
