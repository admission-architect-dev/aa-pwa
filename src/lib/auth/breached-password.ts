import "server-only";

import { createHash } from "node:crypto";

const RANGE_ENDPOINT = "https://api.pwnedpasswords.com/range/";
const CHECK_TIMEOUT_MS = 2_000;

/**
 * AUTH-01: is this password in Have I Been Pwned's list of leaked passwords?
 *
 * k-anonymity: only the first 5 characters of the password's SHA-1 leave the
 * server, and padding hides how many matches came back. If the service is
 * down or slow the check **fails open** (returns false and logs), so an outage
 * never blocks sign-up (decision 2026-11-19). Better Auth's own plugin fails
 * closed, which is why we don't use it.
 */
export async function isPasswordBreached(
  password: string,
  options: { fetchImpl?: typeof fetch; log?: (line: string) => void } = {},
): Promise<boolean> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? console.warn;
  const digest = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = digest.slice(0, 5);
  const suffix = digest.slice(5);
  try {
    const response = await fetchImpl(`${RANGE_ENDPOINT}${prefix}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const body = await response.text();
    for (const line of body.split("\n")) {
      const [candidate, countText] = line.trim().split(":");
      if (candidate === suffix && Number(countText) > 0) return true;
    }
    return false;
  } catch (error) {
    log(
      JSON.stringify({
        level: "warn",
        event: "auth.breached_check_unavailable",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  }
}
