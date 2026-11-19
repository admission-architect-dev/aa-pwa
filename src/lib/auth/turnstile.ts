import "server-only";

const VERIFY_ENDPOINT = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5_000;

/**
 * Cloudflare's published test secret that always passes. Used only when no real
 * secret is configured, which env.ts allows in development and test only.
 */
const ALWAYS_PASS_TEST_SECRET = "1x0000000000000000000000000000000AA";

/**
 * Checks a Cloudflare Turnstile token on the server (AUTH-03: CAPTCHA after
 * 20 failed logins from one IP). Fails closed: if Cloudflare can't be reached,
 * the token counts as not verified.
 */
export async function verifyTurnstile(
  token: string | undefined,
  options: { secret: string | null; ip: string | null; fetchImpl?: typeof fetch },
): Promise<boolean> {
  if (!token) return false;
  const fetchImpl = options.fetchImpl ?? fetch;
  const body = new URLSearchParams({ secret: options.secret ?? ALWAYS_PASS_TEST_SECRET, response: token });
  if (options.ip) body.set("remoteip", options.ip);
  try {
    const response = await fetchImpl(VERIFY_ENDPOINT, { method: "POST", body, signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS) });
    if (!response.ok) return false;
    const result: unknown = await response.json();
    return typeof result === "object" && result !== null && "success" in result && result.success === true;
  } catch {
    return false;
  }
}
