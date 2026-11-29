export interface StoredOtp {
  code: string;
  attempts: number;
}

/** Short-lived one-time codes, keyed by the email + phone pair they were issued for. */
export interface OtpCodeStore {
  save(key: string, code: string, ttlSeconds: number): Promise<void>;
  get(key: string): Promise<StoredOtp | null>;
  /** Returns the new failed-attempt count. */
  recordFailedAttempt(key: string): Promise<number>;
  delete(key: string): Promise<void>;
}

/** Delivers a code to the rider. Demo: logs it. Production: Amazon SNS (SMS) + SES (email). */
export interface OtpSender {
  send(to: { email: string; phone: string }, code: string): Promise<void>;
}
