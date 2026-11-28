import { v7 as uuidv7 } from "uuid";

/** Per-request facts passed to services for audit entries and rate limits. */
export type RequestMeta = {
  requestId: string;
  ip: string | null;
  /** Shown in "your devices" lists; never trusted for security decisions. */
  userAgent?: string | null;
  /** ISO country of the client, from the hosting platform (AUTH-05). Null when unknown. */
  country?: string | null;
};

const INCOMING_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const IP_PATTERN = /^[0-9A-Fa-f:.]{2,45}$/;

/** Keeps a well-formed incoming X-Request-Id so traces can span hops (SRD 2.3). */
export function resolveRequestId(headers: Headers): string {
  const incoming = headers.get("x-request-id");
  return incoming && INCOMING_ID_PATTERN.test(incoming) ? incoming : uuidv7();
}

/**
 * Client IP from X-Forwarded-For, trusting exactly `trustedHops` proxies
 * (risk A9). With 0 hops the header is ignored and the IP is unknown, so a
 * spoofed header can't dodge rate limits. On Vercel use 1.
 */
export function resolveClientIp(headers: Headers, trustedHops: number): string | null {
  if (trustedHops <= 0) return null;
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const candidate = chain[chain.length - trustedHops];
  return candidate && IP_PATTERN.test(candidate) ? candidate : null;
}

/** The host whose edge sets the visitor's country header (AUTH-05). */
export type GeoHost = "vercel" | "netlify" | null;

/**
 * Worked out from runtime settings the host itself sets: Vercel sets VERCEL=1;
 * Netlify functions get SITE_ID and SITE_NAME at runtime (NETLIFY is build-only,
 * and staging is built on GitHub, not Netlify).
 */
export function geoHostFrom(env: Partial<Record<string, string | undefined>>): GeoHost {
  if (env.VERCEL === "1") return "vercel";
  if (env.SITE_ID && env.SITE_NAME) return "netlify";
  return null;
}

const COUNTRY = /^[A-Z]{2}$/;
const countryCode = (value: unknown): string | null => {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return COUNTRY.test(code) ? code : null;
};

/** Netlify's `x-nf-geo`: base64 JSON like {"country":{"code":"PK"}}. Anything else is ignored. */
function netlifyGeoCountry(header: string | null): string | null {
  if (!header || header.length > 2000) return null;
  try {
    const geo: unknown = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    const country = typeof geo === "object" && geo && "country" in geo ? geo.country : null;
    return countryCode(typeof country === "object" && country && "code" in country ? country.code : null);
  } catch {
    return null;
  }
}

/**
 * Client country from the host's edge: Vercel's `x-vercel-ip-country`, or
 * Netlify's `x-nf-geo` (then `x-country`). Each is read only on its own host,
 * which sets it; anywhere else a client could send it (QA bug #3).
 */
export function resolveClientCountry(headers: Headers, host: GeoHost): string | null {
  if (host === "vercel") return countryCode(headers.get("x-vercel-ip-country"));
  if (host === "netlify") return netlifyGeoCountry(headers.get("x-nf-geo")) ?? countryCode(headers.get("x-country"));
  return null;
}

export function requestMetaFromHeaders(headers: Headers, trustedHops: number, geoHost: GeoHost = null): RequestMeta {
  return {
    requestId: resolveRequestId(headers),
    ip: resolveClientIp(headers, trustedHops),
    userAgent: headers.get("user-agent")?.slice(0, 300) ?? null,
    country: resolveClientCountry(headers, geoHost),
  };
}
