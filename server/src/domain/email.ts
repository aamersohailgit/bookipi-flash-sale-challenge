import { z } from 'zod';

export class InvalidEmailError extends Error {
  constructor() {
    super('Enter a valid email address, e.g. rider@example.com');
    this.name = 'InvalidEmailError';
  }
}

const emailSchema = z.string().trim().toLowerCase().max(100).pipe(z.email());

/** Normalized so "Rider@X.com " and "rider@x.com" are the same rider. */
export function parseEmail(raw: unknown): string {
  const result = emailSchema.safeParse(raw);
  if (!result.success) throw new InvalidEmailError();
  return result.data;
}
