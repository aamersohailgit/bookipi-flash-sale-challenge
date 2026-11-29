import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Redis } from 'ioredis';
import { RedisStore, type RedisReply } from 'rate-limit-redis';

/**
 * Per-client-IP limit on purchase attempts. Backed by Redis so the limit is shared across
 * API replicas (in-memory when no client is given, e.g. tests). On AWS, WAF rate rules at
 * the edge would take most of this load off the API.
 */
export function createPurchaseRateLimit(opts: { perMin: number; redis?: Redis }): RequestHandler {
  const { redis } = opts;
  return rateLimit({
    windowMs: 60_000,
    limit: opts.perMin,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(redis && {
      store: new RedisStore({
        prefix: 'ratelimit:purchase:',
        sendCommand: (command: string, ...args: string[]) =>
          redis.call(command, ...args) as Promise<RedisReply>,
      }),
    }),
    handler: (_req, res) => {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'Too many attempts, slow down' });
    },
  });
}
