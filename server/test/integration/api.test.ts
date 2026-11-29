import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/http/app.js';
import { createPurchaseRateLimit } from '../../src/http/rateLimit.js';
import { OtpService } from '../../src/services/OtpService.js';
import { PurchaseService } from '../../src/services/PurchaseService.js';
import { SaleService } from '../../src/services/SaleService.js';
import { createWorld } from '../fakes/fixtures.js';
import { InMemoryOtpCodeStore, RecordingOtpSender } from '../fakes/InMemoryOtp.js';

const SECRET = 'test-secret-at-least-16';

async function setup(opts: { stock?: number; rateLimitPerMin?: number; demoMode?: boolean } = {}) {
  const world = await createWorld(opts.stock ?? 5);
  const app = createApp({
    saleService: new SaleService(world),
    purchaseService: new PurchaseService(world),
    otpService: new OtpService({
      codes: new InMemoryOtpCodeStore(),
      sender: new RecordingOtpSender(),
      secret: SECRET,
      demoMode: opts.demoMode ?? true,
      defaultCountryCode: '91',
      codeTtlSeconds: 300,
      passTtlMs: 30 * 60_000,
    }),
    passSecret: SECRET,
    health: () => world.store.ping(),
    logger: world.logger,
    ...(opts.rateLimitPerMin && {
      rateLimit: createPurchaseRateLimit({ perMin: opts.rateLimitPerMin }),
    }),
  });
  return { app, world };
}

/** Runs the demo OTP flow and returns the rider pass. */
async function verify(app: Express, email: string, phone: string): Promise<string> {
  const sent = await request(app).post('/api/otp/request').send({ email, phone });
  const res = await request(app)
    .post('/api/otp/verify')
    .send({ email, phone, code: sent.body.demoCode });
  return res.body.pass;
}

const buy = (app: Express, pass?: string) => {
  const req = request(app).post('/api/purchases');
  return pass ? req.set('Authorization', `Bearer ${pass}`) : req;
};

describe('GET /api/sale', () => {
  it('returns the sale status and stock', async () => {
    const { app, world } = await setup({ stock: 3 });
    const res = await request(app).get('/api/sale');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      saleId: world.saleId,
      status: 'ACTIVE',
      totalStock: 3,
      stockLeft: 3,
    });
    expect(new Date(res.body.serverTime).toString()).not.toBe('Invalid Date');
  });
});

describe('POST /api/otp/request and /api/otp/verify (demo OTP)', () => {
  it('returns a masked phone and, in demo mode, the code itself', async () => {
    const { app } = await setup();
    const res = await request(app)
      .post('/api/otp/request')
      .send({ email: 'rider.a@demo.in', phone: '+91 98765 00001' });

    expect(res.status).toBe(200);
    expect(res.body.maskedPhone).toBe('•••• 0001');
    expect(res.body.demoCode).toMatch(/^\d{6}$/);
  });

  it('never returns the code outside demo mode', async () => {
    const { app } = await setup({ demoMode: false });
    const res = await request(app)
      .post('/api/otp/request')
      .send({ email: 'rider.a@demo.in', phone: '+91 98765 00001' });
    expect(res.body.demoCode).toBeUndefined();
  });

  it.each([
    [{ email: 'not-an-email', phone: '+91 98765 00001' }, 'INVALID_EMAIL'],
    [{ email: 'rider.a@demo.in', phone: '123' }, 'INVALID_PHONE'],
  ])('rejects %j with %s', async (body, error) => {
    const { app } = await setup();
    const res = await request(app).post('/api/otp/request').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
  });

  it('issues a rider pass for the right code', async () => {
    const { app } = await setup();
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    expect(pass).toMatch(/^[\w-]+\.[\w-]+$/);
  });

  it('rejects a wrong code with INVALID_CODE', async () => {
    const { app } = await setup();
    await request(app)
      .post('/api/otp/request')
      .send({ email: 'rider.a@demo.in', phone: '+91 98765 00001' });
    const res = await request(app)
      .post('/api/otp/verify')
      .send({ email: 'rider.a@demo.in', phone: '+91 98765 00001', code: '000000' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_CODE');
  });

  it('rejects verification without a requested code as CODE_EXPIRED', async () => {
    const { app } = await setup();
    const res = await request(app)
      .post('/api/otp/verify')
      .send({ email: 'rider.a@demo.in', phone: '+91 98765 00001', code: '123456' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('CODE_EXPIRED');
  });
});

describe('POST /api/purchases', () => {
  it('requires a rider pass', async () => {
    const { app } = await setup();
    const missing = await buy(app);
    expect(missing.status).toBe(401);
    expect(missing.body.error).toBe('VERIFICATION_REQUIRED');
    expect((await buy(app, 'forged.pass')).status).toBe(401);
  });

  it('returns 201 SECURED for a verified rider', async () => {
    const { app } = await setup();
    const res = await buy(app, await verify(app, 'Rider.A@Demo.in', '+91 98765 00001'));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ result: 'SECURED', userId: 'rider.a@demo.in' });
  });

  it('same email again → 409 ALREADY_PURCHASED', async () => {
    const { app } = await setup();
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    await buy(app, pass);
    const res = await buy(app, pass);
    expect(res.status).toBe(409);
    expect(res.body.result).toBe('ALREADY_PURCHASED');
  });

  it('new email with the same phone (any format) → 409 ALREADY_PURCHASED', async () => {
    const { app } = await setup();
    await buy(app, await verify(app, 'rider.a@demo.in', '+91 98765 00001'));
    const res = await buy(app, await verify(app, 'rider.a.alt@demo.in', '098765 00001'));
    expect(res.status).toBe(409);
    expect(res.body.result).toBe('ALREADY_PURCHASED');
  });

  it('same email with a new phone → 409 ALREADY_PURCHASED', async () => {
    const { app } = await setup();
    await buy(app, await verify(app, 'rider.a@demo.in', '+91 98765 00001'));
    const res = await buy(app, await verify(app, 'rider.a@demo.in', '+91 98765 00002'));
    expect(res.status).toBe(409);
  });

  it('returns 410 SOLD_OUT when stock is exhausted', async () => {
    const { app } = await setup({ stock: 1 });
    await buy(app, await verify(app, 'rider.a@demo.in', '+91 98765 00001'));
    const res = await buy(app, await verify(app, 'rider.b@demo.in', '+91 98765 00002'));
    expect(res.status).toBe(410);
    expect(res.body.result).toBe('SOLD_OUT');
  });

  it('returns 403 NOT_STARTED / ENDED outside the window', async () => {
    const { app, world } = await setup();
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    world.store.now -= 120_000;
    expect((await buy(app, pass)).body.result).toBe('NOT_STARTED');
    world.store.now += 240_000;
    const ended = await buy(app, pass);
    expect(ended.status).toBe(403);
    expect(ended.body.result).toBe('ENDED');
  });

  it('fails closed with 503 when the inventory store is down, without leaking internals', async () => {
    const { app, world } = await setup();
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    world.store.failNext = new Error('connect ECONNREFUSED 10.0.0.1:6379');
    const res = await buy(app, pass);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'SERVICE_UNAVAILABLE',
      message: 'Service temporarily unavailable, please retry',
    });
  });

  it('rate limits per client IP behind a proxy', async () => {
    const { app } = await setup({ stock: 100, rateLimitPerMin: 3 });
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    const from = (ip: string) =>
      request(app)
        .post('/api/purchases')
        .set('X-Forwarded-For', ip)
        .set('Authorization', `Bearer ${pass}`);

    for (let i = 0; i < 3; i++) expect((await from('1.1.1.1')).status).not.toBe(429);
    const limited = await from('1.1.1.1');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('RATE_LIMITED');
    expect((await from('2.2.2.2')).status).not.toBe(429);
  });
});

describe('GET /api/purchases/me', () => {
  it('reports NONE, then PENDING after buying, then CONFIRMED once persisted', async () => {
    const { app, world } = await setup();
    const pass = await verify(app, 'rider.a@demo.in', '+91 98765 00001');
    const me = () => request(app).get('/api/purchases/me').set('Authorization', `Bearer ${pass}`);

    expect((await me()).body).toEqual({ userId: 'rider.a@demo.in', status: 'NONE' });
    await buy(app, pass);
    expect((await me()).body.status).toBe('PENDING');

    await world.orders.insertIdempotent({
      saleId: world.saleId,
      userId: 'rider.a@demo.in',
      phoneHash: 'ph',
      securedAt: new Date(),
    });
    expect((await me()).body.status).toBe('CONFIRMED');
  });

  it('requires a rider pass', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/purchases/me')).status).toBe(401);
  });
});

describe('robustness', () => {
  it('returns 400 for malformed JSON', async () => {
    const { app } = await setup();
    const res = await request(app)
      .post('/api/otp/request')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_JSON');
  });

  it('returns 413 for an oversized body', async () => {
    const { app } = await setup();
    const res = await request(app)
      .post('/api/otp/request')
      .send({ email: 'a'.repeat(2_000), phone: '1' });
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('PAYLOAD_TOO_LARGE');
  });

  it('liveness is always 200; readiness is 503 when a dependency is down', async () => {
    const { app, world } = await setup();
    expect((await request(app).get('/health/live')).status).toBe(200);
    expect((await request(app).get('/health/ready')).status).toBe(200);
    world.store.failNext = new Error('down');
    expect((await request(app).get('/health/ready')).status).toBe(503);
  });

  it('unknown routes return a JSON 404', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('NOT_FOUND');
  });
});
