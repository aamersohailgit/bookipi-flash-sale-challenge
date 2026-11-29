/** A dependency (Redis, queue, DB) failed; the client may safely retry. Maps to HTTP 503. */
export class ServiceUnavailableError extends Error {
  constructor(message = 'Service temporarily unavailable, please retry', options?: ErrorOptions) {
    super(message, options);
    this.name = 'ServiceUnavailableError';
  }
}
