import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../src/infra/redis/client.js';
import { RedisOtpCodeStore } from '../../src/infra/redis/RedisOtpCodeStore.js';
import { testEnv, uniqueSaleId } from '../helpers/env.js';

let redis: Redis;
let store: RedisOtpCodeStore;

beforeAll(async () => {
  redis = await createRedisClient(testEnv.redisUrl);
  store = new RedisOtpCodeStore(redis);
});

afterAll(async () => {
  await redis.quit();
});

describe('RedisOtpCodeStore', () => {
  it('saves, reads, counts failures and deletes a code', async () => {
    const key = uniqueSaleId('otp');
    await store.save(key, '123456', 60);

    expect(await store.get(key)).toEqual({ code: '123456', attempts: 0 });
    expect(await store.recordFailedAttempt(key)).toBe(1);
    expect(await store.get(key)).toEqual({ code: '123456', attempts: 1 });

    await store.delete(key);
    expect(await store.get(key)).toBeNull();
  });

  it('expires codes after their TTL', async () => {
    const key = uniqueSaleId('otp');
    await store.save(key, '123456', 60);
    expect(await redis.ttl(`otp:${key}`)).toBeGreaterThan(55);
  });

  it('a new request replaces the old code and resets attempts', async () => {
    const key = uniqueSaleId('otp');
    await store.save(key, '111111', 60);
    await store.recordFailedAttempt(key);
    await store.save(key, '222222', 60);
    expect(await store.get(key)).toEqual({ code: '222222', attempts: 0 });
  });
});
