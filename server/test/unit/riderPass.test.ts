import { describe, expect, it } from 'vitest';
import { InvalidPassError, issuePass, readPass } from '../../src/domain/riderPass.js';

const SECRET = 'test-secret-at-least-16';
const rider = { email: 'rider.a@demo.in', phoneHash: 'abc123', maskedPhone: '+91 •••••• 0001' };

describe('rider pass', () => {
  it('round-trips the verified rider', () => {
    const pass = issuePass(rider, SECRET, 30 * 60_000, 1_000);
    expect(readPass(pass, SECRET, 2_000)).toEqual(rider);
  });

  it('rejects a tampered pass', () => {
    const pass = issuePass(rider, SECRET, 60_000, 0);
    const [body, sig] = pass.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), email: 'x@y.z' }),
    ).toString('base64url');
    expect(() => readPass(`${forged}.${sig}`, SECRET, 1)).toThrow(InvalidPassError);
  });

  it('rejects a pass signed with another secret', () => {
    expect(() => readPass(issuePass(rider, 'other-secret-xxxxxx', 60_000, 0), SECRET, 1)).toThrow(
      InvalidPassError,
    );
  });

  it('rejects an expired pass', () => {
    const pass = issuePass(rider, SECRET, 60_000, 0);
    expect(() => readPass(pass, SECRET, 60_001)).toThrow(InvalidPassError);
  });

  it.each(['', 'garbage', 'a.b', undefined])('rejects malformed input %j', (raw) => {
    expect(() => readPass(raw, SECRET, 0)).toThrow(InvalidPassError);
  });
});
