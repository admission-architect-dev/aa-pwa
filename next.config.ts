import type { NextConfig } from "next";

import { searchVisibilityHeaders } from "./src/config/search-visibility";
import { dailyDomainFrom } from "./src/config/video";

const isDev = process.env.NODE_ENV === "development";

/**
 * Content-Security-Policy (SRD 2.4, 5.3).
 *
 * Known gap (decision 2026-11-19, option c): SRD 2.4 asks for a per-request
 * nonce and 5.3 for "no inline scripts". With Next.js, nonces force every page
 * to render per request, which turns off the prerendered pages Cache Components
 * gives us (the Next.js CSP guide says PPR is incompatible with nonces). So
 * scripts allow 'unsafe-inline' for now; try hash-based CSP (experimental SRI)
 * in a follow-up and confirm the trade-off with Haider before launch.
 */
/** The R2 account's upload host, read at build time (an account ID is not a secret). */
const R2_UPLOAD_HOST = /^[a-f0-9]{32}$/.test(process.env.R2_ACCOUNT_ID ?? "") ? `${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : null;

/**
 * BOOK-05: video calls embed Daily Prebuilt from our own Daily domain only. In this iframe mode
 * the call (media, WebSockets, workers) runs inside Daily's frame under Daily's own policy, so
 * our pages need only frame-src for it (Daily's CSP guide, "Daily Prebuilt"); daily-js itself
 * is bundled, so script-src stays 'self'.
 */
const DAILY_ORIGIN = `https://${dailyDomainFrom(process.env.DAILY_DOMAIN)}`;

const contentSecurityPolicy = [
  "default-src 'self'",
  // Cloudflare Turnstile (AUTH-03 CAPTCHA) loads its script and runs in a frame.
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  // Development only: the hot-reload WebSocket, without which dev pages keep fully reloading.
  // QA #29: browsers upload documents straight to our own R2 account (only that host, never *.r2).
  `connect-src 'self'${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}${R2_UPLOAD_HOST ? ` https://${R2_UPLOAD_HOST}` : ""}`,
  // Turnstile, YouTube's privacy-enhanced embeds in articles (CMS-01), and our Daily calls (BOOK-05).
  `frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com ${DAILY_ORIGIN}`,
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

/**
 * LAB-05: code runners. Workers can't touch the page, its DOM or cookies, and
 * this policy lets them load only Pyodide from jsDelivr; connect-src keeps
 * student code from calling our API or anywhere else.
 */
const PYODIDE_ORIGIN = "https://cdn.jsdelivr.net";
const workerHeaders = [
  { key: "Content-Security-Policy", value: `default-src 'none'; script-src ${PYODIDE_ORIGIN} 'wasm-unsafe-eval' 'unsafe-eval'; connect-src ${PYODIDE_ORIGIN}` },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // SRD 5.3. QA bug #4: Speaking AI (SPEAK) records answers, so our own pages may
  // ask for the microphone; embedded frames (Turnstile, YouTube) still can't, and
  // the browser still asks the student first. Site-wide rather than only on
  // /speaking because the policy belongs to the document: a student who clicks
  // through to /speaking from the dashboard keeps the dashboard's policy.
  // BOOK-05: mentor video calls need the camera, microphone and screen sharing in our pages and
  // in the Daily call frame, and nowhere else (not Turnstile, not YouTube).
  {
    key: "Permissions-Policy",
    value: `camera=(self "${DAILY_ORIGIN}"), microphone=(self "${DAILY_ORIGIN}"), display-capture=(self "${DAILY_ORIGIN}"), geolocation=(), payment=()`,
  },
  // SRD 5.3: HSTS with preload (production only, never on localhost).
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

export const REDIRECTS = [
  { source: "/destinations", destination: "/study-in", statusCode: 301 as const },
  { source: "/destinations/:slug", destination: "/study-in/:slug", statusCode: 301 as const },
  { source: "/info/terms", destination: "/terms", statusCode: 301 as const },
  { source: "/info/privacy", destination: "/privacy", statusCode: 301 as const },
  // Pages of the old website that Google still visits. /info/careers and /info/job-opportunities have no match here, so they stay 404.
  { source: "/info/mentorship", destination: "/study-abroad-services", statusCode: 301 as const },
  { source: "/info/visa", destination: "/guides/uk-student-visa-step-by-step", statusCode: 301 as const },
  { source: "/info/visa-support", destination: "/guides/uk-student-visa-step-by-step", statusCode: 301 as const },
  { source: "/info/why-uk", destination: "/study-in/uk", statusCode: 301 as const },
  { source: "/info/cost-study", destination: "/cost-calculator", statusCode: 301 as const },
  { source: "/info/cost-calculator", destination: "/cost-calculator", statusCode: 301 as const },
  { source: "/info/find-university", destination: "/study-in", statusCode: 301 as const },
  { source: "/info/living-abroad", destination: "/study-in", statusCode: 301 as const },
  { source: "/info/test-prep", destination: "/practice-tests", statusCode: 301 as const },
  { source: "/info/student-essentials", destination: "/guides", statusCode: 301 as const },
  { source: "/info/virtual-counselling", destination: "/contact", statusCode: 301 as const },
  { source: "/support-bot", destination: "/assistant", statusCode: 301 as const },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  poweredByHeader: false,
  // The dev server logs every Server Function call with its arguments, which
  // would print passwords from sign-in, sign-up and reset forms into terminals.
  logging: { serverFunctions: false },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  /**
   * One-hop 301s to the canonical pages (no chains). The hub lives at /study-in; /destinations
   * was never a page. /info/* and /support-bot are addresses of the old website.
   */
  async redirects() {
    return REDIRECTS;
  },
  async headers() {
    return [
      { source: "/((?!workers/).*)", headers: [...securityHeaders, ...searchVisibilityHeaders(process.env.APP_ENV)] },
      { source: "/workers/:path*", headers: workerHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
