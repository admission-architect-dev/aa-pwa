import { v7 as uuidv7 } from "uuid";

/**
 * Every collection uses a UUIDv7 string as _id (SRD 2.3: non-guessable,
 * never sequential, and time-ordered for stable cursor tie-breaks).
 */
export const ID_FIELD = {
  type: String,
  default: (): string => uuidv7(),
} as const;

export const BASE_SCHEMA_OPTIONS = {
  timestamps: true,
  versionKey: false,
  // Strict mode drops unknown fields instead of saving them (mass assignment).
  strict: true,
} as const;

export function newId(): string {
  return uuidv7();
}
