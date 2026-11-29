import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const validEnv = {
  MONGO_URL: 'mongodb://localhost:27017/flash_sale',
  REDIS_URL: 'redis://localhost:6379',
  SQS_QUEUE_URL: 'http://localhost:9324/000000000000/orders-queue',
  SALE_START: '2026-12-01T10:00:00.000Z',
  SALE_END: '2026-12-01T11:00:00.000Z',
  SALE_STOCK: '100',
  TOKEN_SECRET: 'test-secret-at-least-16',
};

describe('loadConfig', () => {
  it('parses a valid environment and applies defaults', () => {
    const config = loadConfig(validEnv);

    expect(config.SALE_STOCK).toBe(100);
    expect(config.SALE_START).toEqual(new Date('2026-12-01T10:00:00.000Z'));
    expect(config.SALE_END).toEqual(new Date('2026-12-01T11:00:00.000Z'));
    expect(config.PORT).toBe(3000);
    expect(config.SALE_ID).toBe('flash-sale-1');
    expect(config.AWS_REGION).toBe('us-east-1');
    expect(config.RATE_LIMIT_ENABLED).toBe(true);
    expect(config.RATE_LIMIT_PER_MIN).toBe(30);
    expect(config.RECONCILE_INTERVAL_MS).toBe(60_000);
    expect(config.RECONCILE_GRACE_MS).toBe(120_000);
    expect(config.SQS_ENDPOINT).toBeUndefined();
  });

  it('applies identity defaults: demo OTP on, India country code, 30 min pass', () => {
    const config = loadConfig(validEnv);
    expect(config.OTP_DEMO_MODE).toBe(true);
    expect(config.DEFAULT_COUNTRY_CODE).toBe('91');
    expect(config.PASS_TTL_MINUTES).toBe(30);
  });

  it('requires a signing secret of at least 16 characters', () => {
    expect(() => loadConfig({ ...validEnv, TOKEN_SECRET: 'short' })).toThrow(/TOKEN_SECRET/);
    const { TOKEN_SECRET: _omit, ...env } = validEnv;
    expect(() => loadConfig(env)).toThrow(/TOKEN_SECRET/);
  });

  it('accepts an optional SQS endpoint for local emulation', () => {
    const config = loadConfig({ ...validEnv, SQS_ENDPOINT: 'http://localhost:9324' });
    expect(config.SQS_ENDPOINT).toBe('http://localhost:9324');
  });

  it('accepts an optional dead-letter queue URL for integrity checks', () => {
    const dlq = 'http://localhost:9324/000000000000/orders-dlq';
    expect(loadConfig({ ...validEnv, SQS_DLQ_URL: dlq }).SQS_DLQ_URL).toBe(dlq);
  });

  it('parses RATE_LIMIT_ENABLED=false as boolean false', () => {
    expect(loadConfig({ ...validEnv, RATE_LIMIT_ENABLED: 'false' }).RATE_LIMIT_ENABLED).toBe(false);
  });

  it('rejects a sale whose end is not after its start', () => {
    expect(() => loadConfig({ ...validEnv, SALE_END: validEnv.SALE_START })).toThrow(/SALE_END/);
  });

  it('rejects a missing MONGO_URL', () => {
    const { MONGO_URL: _omit, ...env } = validEnv;
    expect(() => loadConfig(env)).toThrow(/MONGO_URL/);
  });

  it('rejects a non-positive stock', () => {
    expect(() => loadConfig({ ...validEnv, SALE_STOCK: '0' })).toThrow(/SALE_STOCK/);
  });
});
