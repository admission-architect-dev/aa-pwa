/**
 * Decision #9 (6 Dec): staging sits behind one shared password, so the test copy isn't open to
 * the public or search engines. On when STAGING_PASSWORD is set (staging only; never set it in
 * production). Browsers ask once with their own sign-in box (HTTP Basic auth; any user name).
 *
 * Machine callers that can't type a password skip it: the scheduler's job endpoints and payment
 * webhooks (both check their own secret or signature) and the health check.
 */
export const STAGING_OPEN_PATHS = ["/api/v1/jobs/", "/api/v1/payments/webhooks/", "/api/v1/health"] as const;

export function stagingPathIsOpen(pathname: string): boolean {
  return STAGING_OPEN_PATHS.some((open) => (open.endsWith("/") ? pathname.startsWith(open) : pathname === open));
}

async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Compares SHA-256 digests in constant time, so response timing doesn't reveal the password. */
async function samePassword(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index]! ^ b[index]!;
  return difference === 0;
}

/** The password from an "Authorization: Basic …" header, or null. */
export function basicPassword(header: string | null): string | null {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header?.trim() ?? "");
  if (!match?.[1]) return null;
  let decoded: string;
  try {
    decoded = new TextDecoder().decode(Uint8Array.from(atob(match[1]), (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  return colon === -1 ? null : decoded.slice(colon + 1);
}

/** null to let the request through, or the 401 response that asks for the password. */
export async function stagingGate(request: { headers: Headers; pathname: string }, password: string | undefined): Promise<Response | null> {
  if (!password) return null;
  if (stagingPathIsOpen(request.pathname)) return null;
  const given = basicPassword(request.headers.get("authorization"));
  if (given !== null && (await samePassword(given, password))) return null;
  return new Response("This test site needs the staging password.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Admission Architect staging", charset="UTF-8"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
