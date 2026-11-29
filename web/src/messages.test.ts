import { describe, expect, it } from 'vitest';
import { messageFor, type OutcomeCode } from './messages';

describe('messageFor', () => {
  it.each<[OutcomeCode, 'success' | 'info' | 'error']>([
    ['SECURED', 'success'],
    ['ALREADY_PURCHASED', 'info'],
    ['SOLD_OUT', 'error'],
    ['ENDED', 'error'],
    ['NOT_STARTED', 'error'],
    ['RATE_LIMITED', 'error'],
    ['SERVICE_UNAVAILABLE', 'error'],
    ['NETWORK_ERROR', 'error'],
    ['VERIFICATION_REQUIRED', 'error'],
    ['INVALID_EMAIL', 'error'],
    ['INVALID_PHONE', 'error'],
    ['INVALID_CODE', 'error'],
    ['CODE_EXPIRED', 'error'],
    ['TOO_MANY_ATTEMPTS', 'error'],
  ])('%s has tone %s and a non-empty message', (code, tone) => {
    const message = messageFor(code);
    expect(message.tone).toBe(tone);
    expect(message.text.length).toBeGreaterThan(10);
  });

  it('tells a repeat rider that one per rider applies to email and phone', () => {
    expect(messageFor('ALREADY_PURCHASED').text).toMatch(/email or phone/i);
    expect(messageFor('ALREADY_PURCHASED').text).toMatch(/other models/i);
  });

  it('tells a secured buyer that their unit is reserved', () => {
    expect(messageFor('SECURED').text).toMatch(/yours/i);
  });
});
