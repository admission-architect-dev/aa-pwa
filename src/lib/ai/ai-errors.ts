/**
 * The provider didn't answer. `permanent` (400, 401, 403, 404, 422: a bad
 * request, key or model) must never be retried (GUARD-08); the rest (timeouts,
 * 429, 5xx, no key yet) may be retried later with backoff.
 */
export class AiUnavailableError extends Error {
  readonly permanent: boolean;
  constructor(reason: string, permanent = false) {
    super(`AI provider unavailable: ${reason}`);
    this.name = "AiUnavailableError";
    this.permanent = permanent;
  }
}

/** True for errors no retry can fix. */
export function isPermanentAiError(error: unknown): boolean {
  return error instanceof AiUnavailableError && error.permanent;
}

/** The provider replied, but not with JSON matching the requested schema. */
export class AiInvalidOutputError extends Error {
  /** The provider's short error code when it refused the output itself (R141), e.g. "json_validate_failed". */
  readonly code: string | null;
  constructor(code: string | null = null) {
    super("AI output did not match the schema");
    this.name = "AiInvalidOutputError";
    this.code = code;
  }
}
