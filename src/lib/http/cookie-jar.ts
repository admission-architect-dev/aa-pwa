export type CookieOptions = {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax" | "strict";
  path: string;
  /** Seconds. Omitted: a browser-session cookie. */
  maxAge?: number;
};

/**
 * Minimal cookie access for guarded handlers, so services can set session
 * cookies without depending on Next.js (tests use an in-memory jar).
 */
export type CookieJar = {
  get(name: string): string | undefined;
  set(name: string, value: string, options: CookieOptions): void;
  delete(name: string): void;
};

/**
 * Options that expire a cookie. A plain `delete(name)` sends no Secure flag,
 * and browsers ignore a Set-Cookie for a `__Secure-`/`__Host-` name without
 * Secure (RFC 6265bis), so the cookie would survive. Our session cookies use
 * the `__Secure-` prefix in staging and production.
 */
export function expiredCookieOptions(name: string): CookieOptions & { maxAge: 0 } {
  const secure = name.startsWith("__Secure-") || name.startsWith("__Host-");
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 };
}

/** Parses a Cookie request header. Malformed parts are skipped. */
export function parseCookieHeader(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    try {
      cookies.set(name, decodeURIComponent(raw));
    } catch {
      // ignore undecodable values
    }
  }
  return cookies;
}

/** In-memory jar for tests, seeded from a Cookie header. */
export function createMemoryCookieJar(initial: Record<string, string> = {}): CookieJar & { values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    get: (name) => values.get(name),
    set: (name, value) => {
      values.set(name, value);
    },
    delete: (name) => {
      values.delete(name);
    },
  };
}
