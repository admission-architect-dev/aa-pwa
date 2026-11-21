import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

/**
 * Checks `Authorization: Bearer <JOB_SECRET>` for scheduled job endpoints.
 * Compares digests in constant time. No configured secret means no access.
 */
export function verifyJobSecret(headers: Headers, secret: string | null): boolean {
  if (!secret) return false;
  const header = headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  return timingSafeEqual(digest(header.slice("Bearer ".length)), digest(secret));
}
