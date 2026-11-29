import type { Redis } from 'ioredis';
import type { OtpCodeStore, StoredOtp } from '../../ports/Otp.js';

const keyOf = (key: string) => `otp:${key}`;

export class RedisOtpCodeStore implements OtpCodeStore {
  constructor(private readonly redis: Redis) {}

  async save(key: string, code: string, ttlSeconds: number): Promise<void> {
    // Replaces any previous code and resets the attempt counter, atomically.
    await this.redis
      .multi()
      .del(keyOf(key))
      .hset(keyOf(key), 'code', code, 'attempts', 0)
      .expire(keyOf(key), ttlSeconds)
      .exec();
  }

  async get(key: string): Promise<StoredOtp | null> {
    const entry = await this.redis.hgetall(keyOf(key));
    if (!entry.code) return null;
    return { code: entry.code, attempts: Number(entry.attempts ?? 0) };
  }

  async recordFailedAttempt(key: string): Promise<number> {
    return this.redis.hincrby(keyOf(key), 'attempts', 1);
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(keyOf(key));
  }
}
