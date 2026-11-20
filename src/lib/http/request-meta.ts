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

/**
 * Client country from Vercel's edge (`x-vercel-ip-country`). Only trusted when
 * running on Vercel, which sets it itself; anywhere else a client could send it.
 */
export function resolveClientCountry(headers: Headers, onVercel: boolean): string | null {
  if (!onVercel) return null;
  const country = headers.get("x-vercel-ip-country")?.trim().toUpperCase();
  return country && /^[A-Z]{2}$/.test(country) ? country : null;
}

export function requestMetaFromHeaders(headers: Headers, trustedHops: number, onVercel = false): RequestMeta {
  return {
    requestId: resolveRequestId(headers),
    ip: resolveClientIp(headers, trustedHops),
    userAgent: headers.get("user-agent")?.slice(0, 300) ?? null,
    country: resolveClientCountry(headers, onVercel),
  };
}
