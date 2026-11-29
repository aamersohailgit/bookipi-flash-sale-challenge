import { createHmac } from 'node:crypto';

export class InvalidPhoneError extends Error {
  constructor() {
    super('Enter a valid mobile number, e.g. +91 98765 43210');
    this.name = 'InvalidPhoneError';
  }
}

/**
 * Normalizes to E.164 (+<country><number>) so every way of writing the same SIM maps to
 * one rider: "+91 98765 43210", "098765 43210", "9876543210" and "0091 98765 43210" are equal.
 * Numbers without a country code get `defaultCountryCode`.
 */
export function parsePhone(raw: unknown, defaultCountryCode: string): string {
  if (typeof raw !== 'string') throw new InvalidPhoneError();
  let compact = raw.trim().replace(/[\s\-().]/g, '');
  if (compact.startsWith('00')) compact = `+${compact.slice(2)}`;
  const e164 = compact.startsWith('+')
    ? compact
    : `+${defaultCountryCode}${compact.replace(/^0+/, '')}`;
  if (!/^\+\d{8,15}$/.test(e164)) throw new InvalidPhoneError();
  return e164;
}

/** Keyed hash: the raw number is never stored, and the hash can't be reversed without the secret. */
export function hashPhone(e164: string, secret: string): string {
  return createHmac('sha256', secret).update(e164).digest('hex');
}

/** "+919876543210" → "•••• 3210" for display. */
export function maskPhone(e164: string): string {
  return `•••• ${e164.slice(-4)}`;
}
