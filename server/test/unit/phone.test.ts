import { describe, expect, it } from 'vitest';
import { hashPhone, InvalidPhoneError, parsePhone } from '../../src/domain/phone.js';

describe('parsePhone', () => {
  it.each([
    ['+91 98765 00001', '+919876500001'],
    ['+91-98765-00001', '+919876500001'],
    ['(+91) 98765 00001', '+919876500001'],
    ['098765 00001', '+919876500001'],
    ['9876500001', '+919876500001'],
    ['0091 98765 00001', '+919876500001'],
    ['+61 412 345 678', '+61412345678'],
  ])('normalizes %s to %s so one SIM is one rider', (raw, expected) => {
    expect(parsePhone(raw, '91')).toBe(expected);
  });

  it.each(['', '12345', '+1234567890123456', 'call me', undefined, 42])('rejects %j', (raw) => {
    expect(() => parsePhone(raw, '91')).toThrow(InvalidPhoneError);
  });
});

describe('hashPhone', () => {
  it('is stable for the same number and secret, and hides the number', () => {
    const a = hashPhone('+919876500001', 'secret-1');
    expect(a).toBe(hashPhone('+919876500001', 'secret-1'));
    expect(a).not.toContain('9876500001');
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it('differs per secret (not reversible with a rainbow table)', () => {
    expect(hashPhone('+919876500001', 'a')).not.toBe(hashPhone('+919876500001', 'b'));
  });
});
