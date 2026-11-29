export type PurchaseResult = 'SECURED' | 'ALREADY_PURCHASED' | 'SOLD_OUT' | 'NOT_STARTED' | 'ENDED';
export type ErrorCode =
  | 'VERIFICATION_REQUIRED'
  | 'INVALID_EMAIL'
  | 'INVALID_PHONE'
  | 'INVALID_CODE'
  | 'CODE_EXPIRED'
  | 'TOO_MANY_ATTEMPTS'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'NETWORK_ERROR';
export type OutcomeCode = PurchaseResult | ErrorCode;

export type Tone = 'success' | 'info' | 'error';

const MESSAGES: Record<OutcomeCode, { tone: Tone; text: string }> = {
  SECURED: {
    tone: 'success',
    text: "It's yours. Your Shotgun 650 is reserved and your booking is being confirmed.",
  },
  ALREADY_PURCHASED: {
    tone: 'info',
    text: "You've already booked one with this email or phone. It's one per rider. Explore other models in the range.",
  },
  SOLD_OUT: { tone: 'error', text: 'Sold out. All limited-edition bikes have been booked.' },
  ENDED: { tone: 'error', text: 'Bookings have closed for this edition.' },
  NOT_STARTED: {
    tone: 'error',
    text: "Bookings haven't opened yet. Try again when the countdown ends.",
  },
  VERIFICATION_REQUIRED: {
    tone: 'error',
    text: 'Your verification has expired. Verify your email and phone again.',
  },
  INVALID_EMAIL: { tone: 'error', text: 'Enter a valid email address, e.g. rider@example.com' },
  INVALID_PHONE: { tone: 'error', text: 'Enter a valid mobile number, e.g. +91 98765 43210' },
  INVALID_CODE: { tone: 'error', text: "That code doesn't match. Check it and try again." },
  CODE_EXPIRED: { tone: 'error', text: 'That code has expired. Send a new one.' },
  TOO_MANY_ATTEMPTS: { tone: 'error', text: 'Too many wrong codes. Send a new one.' },
  RATE_LIMITED: { tone: 'error', text: 'Too many attempts. Wait a minute, then try again.' },
  SERVICE_UNAVAILABLE: {
    tone: 'error',
    text: "We couldn't process that right now. Please try again in a moment.",
  },
  NETWORK_ERROR: {
    tone: 'error',
    text: "Can't reach the store. Check your connection and try again.",
  },
};

export function messageFor(code: OutcomeCode): { tone: Tone; text: string } {
  return MESSAGES[code];
}
