/**
 * Daily video domain (BOOK-05). Shared by the server env check (env.ts) and the security
 * headers in next.config.ts, which can't import server-only files. Not a secret.
 */
export const DEFAULT_DAILY_DOMAIN = "admissionarchitect.daily.co";

/** One subdomain of daily.co, nothing else (it goes into the CSP and Permissions-Policy). */
export const DAILY_DOMAIN_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}\.daily\.co$/;

/** DAILY_DOMAIN when it is a valid Daily domain; otherwise ours. */
export function dailyDomainFrom(value: string | undefined): string {
  const domain = value?.trim().toLowerCase() ?? "";
  return DAILY_DOMAIN_PATTERN.test(domain) ? domain : DEFAULT_DAILY_DOMAIN;
}
