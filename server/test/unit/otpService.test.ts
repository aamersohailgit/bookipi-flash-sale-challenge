import { describe, expect, it } from 'vitest';
import { hashPhone } from '../../src/domain/phone.js';
import { readPass } from '../../src/domain/riderPass.js';
import {
  InvalidCodeError,
  OtpExpiredError,
  OtpService,
  TooManyAttemptsError,
} from '../../src/services/OtpService.js';
import { InMemoryOtpCodeStore, RecordingOtpSender } from '../fakes/InMemoryOtp.js';

const SECRET = 'test-secret-at-least-16';

function setup(demoMode = true) {
  const codes = new InMemoryOtpCodeStore();
  const sender = new RecordingOtpSender();
  const service = new OtpService({
    codes,
    sender,
    secret: SECRET,
    demoMode,
    defaultCountryCode: '91',
    codeTtlSeconds: 300,
    passTtlMs: 30 * 60_000,
  });
  return { codes, sender, service };
}

describe('OtpService.request', () => {
  it('sends a 6-digit code to the normalized email and phone', async () => {
    const { service, sender } = setup();
    await service.request(' Rider.A@demo.in ', '098765 00001');
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ email: 'rider.a@demo.in', phone: '+919876500001' });
    expect(sender.sent[0]!.code).toMatch(/^\d{6}$/);
  });

  it('returns the code to the client only in demo mode', async () => {
    const demo = setup(true);
    const res = await demo.service.request('rider.a@demo.in', '+91 98765 00001');
    expect(res.demoCode).toBe(demo.sender.sent[0]!.code);
    expect(res.maskedPhone).toBe('•••• 0001');

    const real = setup(false);
    expect(
      (await real.service.request('rider.a@demo.in', '+91 98765 00001')).demoCode,
    ).toBeUndefined();
  });
});

describe('OtpService.verify', () => {
  it('issues a rider pass carrying the email and hashed phone', async () => {
    const { service } = setup();
    const { demoCode } = await service.request('rider.a@demo.in', '+91 98765 00001');

    const { pass } = await service.verify('RIDER.A@demo.in', '98765 00001', demoCode!);

    expect(readPass(pass, SECRET)).toEqual({
      email: 'rider.a@demo.in',
      phoneHash: hashPhone('+919876500001', SECRET),
      maskedPhone: '•••• 0001',
    });
  });

  it('rejects a wrong code and counts the attempt', async () => {
    const { service, codes } = setup();
    await service.request('rider.a@demo.in', '+91 98765 00001');
    await expect(
      service.verify('rider.a@demo.in', '+91 98765 00001', '000000'),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    expect([...codes.codes.values()][0]!.attempts).toBe(1);
  });

  it('locks the code after 5 wrong attempts', async () => {
    const { service } = setup();
    const { demoCode } = await service.request('rider.a@demo.in', '+91 98765 00001');
    for (let i = 0; i < 5; i++) {
      await service.verify('rider.a@demo.in', '+91 98765 00001', 'nope').catch(() => {});
    }
    await expect(
      service.verify('rider.a@demo.in', '+91 98765 00001', demoCode!),
    ).rejects.toBeInstanceOf(TooManyAttemptsError);
  });

  it('rejects when no code was requested or it expired', async () => {
    const { service } = setup();
    await expect(
      service.verify('rider.a@demo.in', '+91 98765 00001', '123456'),
    ).rejects.toBeInstanceOf(OtpExpiredError);
  });

  it('a code is single-use', async () => {
    const { service } = setup();
    const { demoCode } = await service.request('rider.a@demo.in', '+91 98765 00001');
    await service.verify('rider.a@demo.in', '+91 98765 00001', demoCode!);
    await expect(
      service.verify('rider.a@demo.in', '+91 98765 00001', demoCode!),
    ).rejects.toBeInstanceOf(OtpExpiredError);
  });

  it('a code is bound to its email and phone pair', async () => {
    const { service } = setup();
    const { demoCode } = await service.request('rider.a@demo.in', '+91 98765 00001');
    await expect(
      service.verify('rider.b@demo.in', '+91 98765 00001', demoCode!),
    ).rejects.toBeInstanceOf(OtpExpiredError);
  });
});
