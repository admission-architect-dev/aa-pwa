/** Error codes from SRD Appendix B (plus INTERNAL_ERROR), with their HTTP status. */
export const ERROR_CODES = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  TOKEN_EXPIRED: 401,
  ENTITLEMENT_REQUIRED: 402,
  FORBIDDEN: 403,
  CONSENT_REQUIRED: 403,
  MFA_REQUIRED: 403,
  NOT_FOUND: 404,
  BOOKING_SLOT_TAKEN: 409,
  SECTION_CLOSED: 409,
  QUOTE_EXPIRED: 409,
  NOT_ELIGIBLE: 409,
  INVALID_STATE: 409,
  QUOTA_EXCEEDED: 413,
  FILE_TOO_LARGE: 413,
  BUSINESS_RULE_VIOLATION: 422,
  RATE_LIMITED: 429,
  DAILY_LIMIT_REACHED: 429,
  INTERNAL_ERROR: 500,
  DEPENDENCY_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export type ErrorDetail = {
  field?: string;
  code: string;
  message: string;
};

/** Standard error body (SRD 2.3). */
export type ErrorBody = {
  error: {
    code: ErrorCode;
    message: string;
    details: ErrorDetail[];
    requestId: string;
  };
};

/**
 * The one error type features throw for expected failures. Its message is
 * shown to users, so keep it plain and free of internals.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ErrorDetail[];

  constructor(code: ErrorCode, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_CODES[code];
    this.details = details;
  }
}

const SAFE_INTERNAL_MESSAGE = "Something went wrong. Please try again.";

/**
 * Turns any thrown value into the standard body. Unexpected errors are logged
 * on the server (with the requestId) and returned as a generic INTERNAL_ERROR:
 * no error text, no stack trace (SRD 2.3).
 */
export function toErrorBody(error: unknown, requestId: string): { status: number; body: ErrorBody } {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: { error: { code: error.code, message: error.message, details: error.details, requestId } },
    };
  }
  const err = error instanceof Error ? error : new Error(String(error));
  console.error(JSON.stringify({ level: "error", requestId, error: err.message, stack: err.stack }));
  return {
    status: 500,
    body: { error: { code: "INTERNAL_ERROR", message: SAFE_INTERNAL_MESSAGE, details: [], requestId } },
  };
}
