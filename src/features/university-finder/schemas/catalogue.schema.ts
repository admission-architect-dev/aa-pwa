import { z } from "zod";

/** Field rules shared by the catalogue forms (UNI-02) and the catalogue import. */

/** Fee sources must be secure pages (UNI-02). */
export const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url("Enter a full web address")
  .refine((value) => value.startsWith("https://"), "Use an https:// address");

/**
 * Course pages and university websites: https:// or http:// (about 1 in 8 UK course pages in
 * the official dataset are still http). Never javascript:, data: or other schemes.
 */
export const webUrl = z
  .string()
  .trim()
  .max(500)
  .url("Enter a full web address")
  .refine((value) => /^https?:\/\//i.test(value), "Use an https:// or http:// address");

export const countryCode = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a two-letter country code");
export const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31");
export const academicYear = z.string().trim().regex(/^\d{4}(\/\d{2}|\/\d{4})?$/, "Use a year like 2026/27");
export const ielts = z.number().min(0).max(9).multipleOf(0.5);
export const MAX_TUITION_MINOR = 1_000_000_000_00;

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

/** UNI-02: the fee source should be the university's own site, when we know it. */
export function isUniversitySource(sourceUrl: string, website: string | null): boolean {
  if (!website) return true;
  const source = hostOf(sourceUrl);
  const own = hostOf(website);
  return source === own || source.endsWith(`.${own}`);
}

export function siteHost(website: string | null): string {
  return hostOf(website ?? "https://example.com");
}
