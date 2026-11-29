import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import { InvalidEmailError } from '../domain/email.js';
import { InvalidPhoneError } from '../domain/phone.js';
import { InvalidPassError } from '../domain/riderPass.js';
import { InvalidCodeError, OtpExpiredError, TooManyAttemptsError } from '../services/OtpService.js';
import { ServiceUnavailableError } from '../services/errors.js';

interface HttpErrorLike {
  type?: string;
  status?: number;
}

type ErrorClass = new (...args: never[]) => Error;

/** Client-facing errors: [type, HTTP status, machine-readable code]. Messages are safe to show. */
const KNOWN_ERRORS: Array<[ErrorClass, number, string]> = [
  [InvalidEmailError, 400, 'INVALID_EMAIL'],
  [InvalidPhoneError, 400, 'INVALID_PHONE'],
  [InvalidCodeError, 400, 'INVALID_CODE'],
  [OtpExpiredError, 400, 'CODE_EXPIRED'],
  [TooManyAttemptsError, 429, 'TOO_MANY_ATTEMPTS'],
  [InvalidPassError, 401, 'VERIFICATION_REQUIRED'],
];

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Route not found' });
};

/**
 * Client mistakes map to 4xx. Anything else means a dependency (Redis, SQS, MongoDB) failed:
 * the API is stateless, so we answer 503 — "retry later" — and never leak internals.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, _req, res, _next) => {
    const known = KNOWN_ERRORS.find(([type]) => err instanceof type);
    if (known) {
      const [, status, code] = known;
      res.status(status).json({ error: code, message: (err as Error).message });
      return;
    }
    const httpError = err as HttpErrorLike;
    if (httpError.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'INVALID_JSON', message: 'Request body is not valid JSON' });
      return;
    }
    if (httpError.type === 'entity.too.large') {
      res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' });
      return;
    }

    logger.error({ err }, 'request failed');
    res.status(503).json({
      error: 'SERVICE_UNAVAILABLE',
      message: new ServiceUnavailableError().message,
    });
  };
}
