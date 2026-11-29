import { randomInt } from 'node:crypto';
import { parseEmail } from '../domain/email.js';
import { hashPhone, maskPhone, parsePhone } from '../domain/phone.js';
import { issuePass } from '../domain/riderPass.js';
import type { OtpCodeStore, OtpSender } from '../ports/Otp.js';

const MAX_ATTEMPTS = 5;

export class InvalidCodeError extends Error {
  constructor() {
    super("That code doesn't match. Check it and try again.");
    this.name = 'InvalidCodeError';
  }
}

export class OtpExpiredError extends Error {
  constructor() {
    super('That code has expired. Request a new one.');
    this.name = 'OtpExpiredError';
  }
}

export class TooManyAttemptsError extends Error {
  constructor() {
    super('Too many wrong codes. Request a new one.');
    this.name = 'TooManyAttemptsError';
  }
}

interface Deps {
  codes: OtpCodeStore;
  sender: OtpSender;
  secret: string;
  demoMode: boolean;
  defaultCountryCode: string;
  codeTtlSeconds: number;
  passTtlMs: number;
}

/**
 * Verifies that a rider controls an email and a phone before the sale, then issues a signed
 * rider pass. Doing this ahead of the rush keeps SMS/email providers off the purchase path.
 */
export class OtpService {
  constructor(private readonly deps: Deps) {}

  async request(
    rawEmail: unknown,
    rawPhone: unknown,
  ): Promise<{ maskedPhone: string; demoCode?: string }> {
    const { email, phone, key } = this.identify(rawEmail, rawPhone);
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.deps.codes.save(key, code, this.deps.codeTtlSeconds);
    await this.deps.sender.send({ email, phone }, code);
    return { maskedPhone: maskPhone(phone), ...(this.deps.demoMode && { demoCode: code }) };
  }

  async verify(
    rawEmail: unknown,
    rawPhone: unknown,
    rawCode: unknown,
  ): Promise<{ pass: string; maskedPhone: string }> {
    const { email, phone, phoneHash, key } = this.identify(rawEmail, rawPhone);
    const stored = await this.deps.codes.get(key);
    if (!stored) throw new OtpExpiredError();
    if (stored.attempts >= MAX_ATTEMPTS) throw new TooManyAttemptsError();
    if (String(rawCode).trim() !== stored.code) {
      await this.deps.codes.recordFailedAttempt(key);
      throw new InvalidCodeError();
    }

    await this.deps.codes.delete(key);
    const maskedPhone = maskPhone(phone);
    const pass = issuePass(
      { email, phoneHash, maskedPhone },
      this.deps.secret,
      this.deps.passTtlMs,
    );
    return { pass, maskedPhone };
  }

  private identify(rawEmail: unknown, rawPhone: unknown) {
    const email = parseEmail(rawEmail);
    const phone = parsePhone(rawPhone, this.deps.defaultCountryCode);
    const phoneHash = hashPhone(phone, this.deps.secret);
    return { email, phone, phoneHash, key: `${email}|${phoneHash}` };
  }
}
