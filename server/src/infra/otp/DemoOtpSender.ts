import type { Logger } from 'pino';
import { maskPhone } from '../../domain/phone.js';
import type { OtpSender } from '../../ports/Otp.js';

/**
 * Demo stand-in for SMS + email delivery: logs that a code was issued (the code itself is
 * returned to the client in demo mode). In production, implement OtpSender with Amazon SNS
 * (SMS) and Amazon SES (email); nothing else changes.
 */
export class DemoOtpSender implements OtpSender {
  constructor(private readonly logger: Logger) {}

  async send(to: { email: string; phone: string }): Promise<void> {
    this.logger.info({ email: to.email, phone: maskPhone(to.phone) }, 'demo OTP issued (not sent)');
  }
}
