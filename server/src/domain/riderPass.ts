import { createHmac, timingSafeEqual } from 'node:crypto';

/** A rider who proved ownership of an email and a phone (demo: via dummy OTP). */
export interface VerifiedRider {
  email: string;
  phoneHash: string;
  maskedPhone: string;
}

export class InvalidPassError extends Error {
  constructor() {
    super('Verification expired or invalid. Verify your email and phone again.');
    this.name = 'InvalidPassError';
  }
}

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

/**
 * Compact HMAC-signed token ("<payload>.<signature>"). Verifying it is pure CPU, so the
 * purchase hot path needs no database or session lookup.
 */
export function issuePass(
  rider: VerifiedRider,
  secret: string,
  ttlMs: number,
  now = Date.now(),
): string {
  const body = Buffer.from(JSON.stringify({ ...rider, exp: now + ttlMs })).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function readPass(raw: unknown, secret: string, now = Date.now()): VerifiedRider {
  if (typeof raw !== 'string') throw new InvalidPassError();
  const [body, signature, extra] = raw.split('.');
  if (!body || !signature || extra !== undefined) throw new InvalidPassError();

  const expected = Buffer.from(sign(body, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new InvalidPassError();
  }

  try {
    const { email, phoneHash, maskedPhone, exp } = JSON.parse(
      Buffer.from(body, 'base64url').toString(),
    ) as VerifiedRider & { exp: number };
    if (typeof exp !== 'number' || now > exp) throw new InvalidPassError();
    return { email, phoneHash, maskedPhone };
  } catch {
    throw new InvalidPassError();
  }
}
