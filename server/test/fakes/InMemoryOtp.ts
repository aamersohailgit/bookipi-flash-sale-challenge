import type { OtpCodeStore, OtpSender, StoredOtp } from '../../src/ports/Otp.js';

export class InMemoryOtpCodeStore implements OtpCodeStore {
  readonly codes = new Map<string, StoredOtp>();

  async save(key: string, code: string): Promise<void> {
    this.codes.set(key, { code, attempts: 0 });
  }

  async get(key: string): Promise<StoredOtp | null> {
    return this.codes.get(key) ?? null;
  }

  async recordFailedAttempt(key: string): Promise<number> {
    const entry = this.codes.get(key);
    if (!entry) return 0;
    entry.attempts += 1;
    return entry.attempts;
  }

  async delete(key: string): Promise<void> {
    this.codes.delete(key);
  }
}

export class RecordingOtpSender implements OtpSender {
  readonly sent: Array<{ email: string; phone: string; code: string }> = [];

  async send(to: { email: string; phone: string }, code: string): Promise<void> {
    this.sent.push({ ...to, code });
  }
}
