/** The provider can't answer right now (no key, rate limit, outage, timeout). */
export class AiUnavailableError extends Error {
  constructor(reason: string) {
    super(`AI provider unavailable: ${reason}`);
    this.name = "AiUnavailableError";
  }
}

/** The provider replied, but not with JSON matching the requested schema. */
export class AiInvalidOutputError extends Error {
  constructor() {
    super("AI output did not match the schema");
    this.name = "AiInvalidOutputError";
  }
}
