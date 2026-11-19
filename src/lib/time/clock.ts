/**
 * Time source for business rules (SLA, expiry, holds). Inject it instead of
 * calling `new Date()` in services, and never use database timestamps
 * (createdAt/updatedAt) for business timers (risk B8).
 */
export type Clock = {
  now(): Date;
};

export const systemClock: Clock = {
  now: () => new Date(),
};

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
