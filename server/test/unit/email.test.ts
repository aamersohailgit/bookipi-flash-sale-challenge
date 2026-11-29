import { describe, expect, it } from 'vitest';
import { InvalidEmailError, parseEmail } from '../../src/domain/email.js';

describe('parseEmail', () => {
  it('trims and lower-cases', () => {
    expect(parseEmail('  Rider.A@Demo.IN ')).toBe('rider.a@demo.in');
  });

  it.each(['rider', 'rider@', '@demo.in', 'a b@demo.in', '', undefined, 42])(
    'rejects %j',
    (raw) => {
      expect(() => parseEmail(raw)).toThrow(InvalidEmailError);
    },
  );
});
