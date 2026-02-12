/**
 * Structured errors for the integration layer. Callers get these, not raw UPS/HTTP details.
 */
export type CarrierErrorCode =
  | "AUTH_FAILED"
  | "RATE_REQUEST_FAILED"
  | "INVALID_RESPONSE"
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR"
  | "NETWORK_ERROR";

export class CarrierError extends Error {
  constructor(
    message: string,
    public readonly code: CarrierErrorCode,
    public readonly statusCode?: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "CarrierError";
    Object.setPrototypeOf(this, CarrierError.prototype);
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      details: this.details,
    };
  }
}

export function isCarrierError(e: unknown): e is CarrierError {
  return e instanceof CarrierError;
}
