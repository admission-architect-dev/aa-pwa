import "server-only";

import { z } from "zod";

import { type GeoHost, geoHostFrom } from "@/lib/http/request-meta";

import { DAILY_DOMAIN_PATTERN, DEFAULT_DAILY_DOMAIN } from "./video";

/**
 * Server environment, validated with Zod (SRD 2.4). Server-only: secrets never
 * reach the browser. In development and test everything is optional so a fresh
 * clone runs without a .env.local; staging and production must set every secret.
 *
 * APP_ENV is separate from NODE_ENV because Next.js only sets NODE_ENV to
 * development/production/test, and staging runs production builds.
 */
const optionalValue = z.string().trim().min(1).optional();

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_ENV: z.enum(["development", "test", "staging", "production"]).optional(),
    /** Public base URL for links in emails and metadata. Never taken from the request Host header. */
    APP_URL: z.string().trim().pipe(z.url({ protocol: /^https?$/ })).default("http://localhost:3000"),
    /** MongoDB Atlas connection link (SRD 2.1). aa_dev / aa_test databases, never the production cluster. */
    MONGODB_URI: z
      .string()
      .trim()
      .refine((value) => /^mongodb(\+srv)?:\/\//.test(value), "Must be a mongodb:// or mongodb+srv:// URI")
      .optional(),
    /**
     * Database name, when MONGODB_URI doesn't end in one (2026-11-29: production's link
     * named none, so MongoDB silently used "test"). Overrides the name in the link.
     * Not secret, so it can be set without editing the secret link.
     */
    MONGODB_DB: z.preprocess(
      (value) => (typeof value === "string" ? value.trim() || undefined : value),
      z.string().regex(/^[A-Za-z0-9_-]{1,38}$/, "Use letters, numbers, _ or - (no spaces)").optional(),
    ),
    /**
     * Cloudflare R2 file storage (QA #29, R110). All four or none: with none, files stay in
     * MongoDB GridFS and uploads go through the app (4 MB per request on Vercel).
     */
    R2_ACCOUNT_ID: z.string().trim().regex(/^[a-f0-9]{32}$/, "The 32-character Cloudflare account ID").optional(),
    R2_ACCESS_KEY_ID: optionalValue,
    R2_SECRET_ACCESS_KEY: optionalValue,
    R2_BUCKET: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, "A bucket name: lower-case letters, digits and -").optional(),
    /** Secret for the auth library (Better Auth or Auth.js: open decision #12). At least 32 characters. */
    AUTH_SECRET: z.string().trim().min(32, "Use at least 32 random characters").optional(),
    /**
     * How many reverse proxies to trust in X-Forwarded-For when working out the
     * client IP for rate limits. 0 = trust none (local); 1 on Vercel or behind one proxy.
     * Wrong values let attackers fake their IP and dodge limits. Required (at least 1)
     * in staging and production: with 0 every visitor shares one rate-limit bucket.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).optional(),
    /** Resend API key for transactional email (SRD 2.2: Postmark, SES or Resend; Resend chosen 2026-11-19). */
    RESEND_API_KEY: optionalValue,
    /** Sender for transactional email, e.g. "Admission Architect <no-reply@example.com>". */
    EMAIL_FROM: z.string().trim().min(3).max(200).optional(),
    /** Decision #9: staging only. When set, every page asks for this shared password (src/lib/http/staging-gate.ts). */
    STAGING_PASSWORD: z.string().trim().min(12, "STAGING_PASSWORD: use at least 12 characters").max(200).optional(),
    /** Set to "1" by Vercel on its servers. Only then are Vercel's geo headers trusted. */
    VERCEL: z.string().optional(),
    // Netlify sets these in functions at runtime (QA bug #3: trust its country header).
    SITE_ID: z.string().optional(),
    SITE_NAME: z.string().optional(),
    /** Groq API key for the AI gateway (src/lib/ai, server-only). */
    GROQ_API_KEY: optionalValue,
    /** Chat model for the AI gateway (KB-10). Defaults to the model in src/lib/ai/gateway.ts. */
    AI_MODEL: z.string().trim().min(1).max(100).optional(),
    /** Site-wide assistant messages per day (KB-05). Protects the provider's free tier. */
    AI_DAILY_MESSAGE_CAP: z.preprocess((value) => (typeof value === "string" && !value.trim() ? undefined : value), z.coerce.number().int().min(0).max(1_000_000).optional()),
    /** GUARD-14: "1" stops every paid AI and speech call at once, without a deploy or the admin setting. */
    PAID_CALLS_OFF: z.enum(["0", "1"]).optional(),
    /** NOTIF-02 Web Push (VAPID). Make a pair with `node scripts/generate-vapid-keys.mjs`. The public key is sent to browsers; the private key never is. */
    VAPID_PUBLIC_KEY: optionalValue,
    VAPID_PRIVATE_KEY: optionalValue,
    /** Contact for push services, e.g. "mailto:info@theadmissionarchitect.com". */
    VAPID_SUBJECT: z.string().trim().max(200).optional(),
    /** Cloudflare Turnstile CAPTCHA: secret (server) and site key (public, shown in forms). */
    TURNSTILE_SECRET_KEY: optionalValue,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalValue,
    /** Bearer secret for scheduled job endpoints such as the lead SLA alert (LEAD-03). */
    JOB_SECRET: z.string().trim().min(32, "Use at least 32 random characters").optional(),
    /** Sign in with Google (AUTH-04). Server-only; set both or neither (neither hides the button). */
    GOOGLE_CLIENT_ID: optionalValue,
    GOOGLE_CLIENT_SECRET: optionalValue,
    /**
     * New student accounts (email and Google). Owner decision 2026-11-24: the 12 Dec
     * launch is waitlist-only (SRD 11, Phase 0). Unset = open locally, closed elsewhere.
     */
    /** Daily video calls (BOOK-05): REST API key. Server-only, never logged or sent to a browser. Required in production. */
    DAILY_API_KEY: optionalValue,
    /** Daily domain the call frames load from, e.g. "admissionarchitect.daily.co". Not secret. */
    DAILY_DOMAIN: z.preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() || undefined : value),
      z.string().regex(DAILY_DOMAIN_PATTERN, "A Daily domain such as admissionarchitect.daily.co").optional(),
    ),
    STUDENT_SIGN_UP: z.preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() || undefined : value),
      z.enum(["open", "closed"]).optional(),
    ),
  })
  .superRefine((env, ctx) => {
    const r2 = [env.R2_ACCOUNT_ID, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY, env.R2_BUCKET];
    if (r2.some(Boolean) && !r2.every(Boolean)) {
      ctx.addIssue({ code: "custom", path: ["R2_BUCKET"], message: "set all four R2_ settings, or none" });
    }
    if (env.GOOGLE_CLIENT_ID && !env.GOOGLE_CLIENT_SECRET) {
      ctx.addIssue({ code: "custom", path: ["GOOGLE_CLIENT_SECRET"], message: "set it too, or remove GOOGLE_CLIENT_ID" });
    }
    if (env.GOOGLE_CLIENT_SECRET && !env.GOOGLE_CLIENT_ID) {
      ctx.addIssue({ code: "custom", path: ["GOOGLE_CLIENT_ID"], message: "set it too, or remove GOOGLE_CLIENT_SECRET" });
    }
  })
  .transform((env) => ({ ...env, APP_ENV: env.APP_ENV ?? env.NODE_ENV }));

/** Required outside development and test. */
const REQUIRED_OUTSIDE_LOCAL = [
  "MONGODB_URI",
  "AUTH_SECRET",
  "GROQ_API_KEY",
  "TURNSTILE_SECRET_KEY",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "JOB_SECRET",
] as const;

/** Public variables whose names look secret-like but are meant for the browser. */
const PUBLIC_ALLOWLIST = new Set(["NEXT_PUBLIC_TURNSTILE_SITE_KEY"]);
const SECRET_NAME = /KEY|SECRET|TOKEN|PASSWORD/i;

export type AppEnv = "development" | "test" | "staging" | "production";

export type AppEnvConfig = {
  appEnv: AppEnv;
  /** Without a trailing slash. */
  appUrl: string;
  trustProxyHops: number;
  /** The host whose country header can be trusted (AUTH-05 device country, QA bug #3). */
  geoHost: GeoHost;
  mongodbUri: string | null;
  /** QA #29: R2 file storage; null keeps files in GridFS. */
  r2?: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string } | null;
  /** MONGODB_DB: overrides the database named in the link. Null: use the link's. */
  mongodbDb?: string | null;
  authSecret: string | null;
  groqApiKey: string | null;
  /** Unset: the gateway's default model. */
  aiModel?: string | null;
  /** Unset: the assistant's default daily cap. */
  aiDailyMessageCap?: number | null;
  /** GUARD-14 environment override of the kill switch. */
  paidCallsOff?: boolean;
  /** NOTIF-02: unset = push is off. */
  vapidPublicKey?: string | null;
  vapidPrivateKey?: string | null;
  vapidSubject?: string | null;
  turnstileSecretKey: string | null;
  turnstileSiteKey: string | null;
  resendApiKey: string | null;
  emailFrom: string | null;
  /** Null locally unless set: job endpoints then refuse every call. */
  jobSecret: string | null;
  /** Both null when Google sign-in is off. */
  googleClientId: string | null;
  googleClientSecret: string | null;
  /** Daily video calls. Null key: calls are off here (development and test only). */
  dailyApiKey?: string | null;
  /** Without scheme, e.g. "admissionarchitect.daily.co". */
  dailyDomain?: string;
  /** STUDENT_SIGN_UP. Unset: see `studentSignUpOpen`. */
  studentSignUp?: "open" | "closed" | null;
};

/**
 * Whether new student accounts can be created (email sign-up and first-time Google).
 * Fails closed: outside development and test it must be set to "open" explicitly.
 * Existing accounts, staff and guardian approvals are not affected.
 */
export function studentSignUpOpen(env: Pick<AppEnvConfig, "appEnv" | "studentSignUp">): boolean {
  if (env.studentSignUp) return env.studentSignUp === "open";
  return env.appEnv === "development" || env.appEnv === "test";
}

function fail(problems: string[]): never {
  throw new Error(`Invalid environment configuration:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
}

/**
 * Server-only secrets that no page needs while `next build` prerenders. Hosts
 * that hide secret values from builds (Netlify masks them for CLI builds, R92)
 * would otherwise fail the format checks below. At run time they are checked
 * in full, and with them unset during the build any accidental build-time use
 * fails loudly (no database link, job endpoints refuse every call).
 */
// MONGODB_DB too: Vercel gives GitHub builds a placeholder for any Sensitive setting (R139),
// and twice on 17 Dec 2026 that placeholder failed the database-name check.
const NOT_NEEDED_TO_BUILD = ["MONGODB_URI", "MONGODB_DB", "AUTH_SECRET", "JOB_SECRET", "DAILY_API_KEY"] as const;

/**
 * Parses and checks environment variables. Throws a readable list of problems
 * that names the variables but never echoes their values.
 */
export function loadEnv(input: Record<string, string | undefined>): AppEnvConfig {
  const building = input.NEXT_PHASE === "phase-production-build";
  const source = building ? { ...input, ...Object.fromEntries(NOT_NEEDED_TO_BUILD.map((name) => [name, undefined])) } : input;
  const leaked = Object.keys(source).filter(
    (name) => name.startsWith("NEXT_PUBLIC_") && SECRET_NAME.test(name) && !PUBLIC_ALLOWLIST.has(name),
  );
  if (leaked.length > 0) {
    fail(leaked.map((name) => `${name}: secrets must not use the NEXT_PUBLIC_ prefix (it is sent to every browser)`));
  }

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) fail(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
  const env = parsed.data;

  const isLocal = env.APP_ENV === "development" || env.APP_ENV === "test";
  if (!isLocal) {
    const required = REQUIRED_OUTSIDE_LOCAL.filter((key) => !(building && (NOT_NEEDED_TO_BUILD as readonly string[]).includes(key)));
    const problems: string[] = required.filter((key) => !env[key]).map(
      (key) => `${key}: required in staging and production`,
    );
    if (!env.APP_URL.startsWith("https://")) problems.push("APP_URL: must be https in staging and production");
    if (!env.TRUST_PROXY_HOPS) {
      problems.push("TRUST_PROXY_HOPS: required in staging and production (1 on Vercel), or every visitor shares one rate limit");
    }
    const database = env.MONGODB_DB ?? databaseInUri(source.MONGODB_URI);
    if (env.MONGODB_URI && !building && !database) {
      problems.push('MONGODB_URI: names no database, so MongoDB would use "test". Put /<name> before the ? or set MONGODB_DB');
    }
    if (database && RESERVED_DATABASES.has(database)) {
      problems.push(`MONGODB_URI/MONGODB_DB: "${database}" is MongoDB's default or system database, not this environment's`);
    }
    if (env.APP_ENV === "production" && !building && !env.DAILY_API_KEY) {
      problems.push("DAILY_API_KEY: required in production (mentor sessions use Daily video calls)");
    }
    if (env.APP_ENV === "production" && env.STAGING_PASSWORD) {
      problems.push("STAGING_PASSWORD: must not be set in production (it would lock the live site)");
    }
    if (problems.length > 0) fail(problems);
  }

  return {
    appEnv: env.APP_ENV,
    appUrl: env.APP_URL.replace(/\/+$/, ""),
    trustProxyHops: env.TRUST_PROXY_HOPS ?? 0,
    geoHost: geoHostFrom({ VERCEL: env.VERCEL, SITE_ID: env.SITE_ID, SITE_NAME: env.SITE_NAME }),
    mongodbUri: env.MONGODB_URI ?? null,
    mongodbDb: env.MONGODB_DB ?? null,
    r2:
      env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET
        ? { accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET }
        : null,
    authSecret: env.AUTH_SECRET ?? null,
    groqApiKey: env.GROQ_API_KEY ?? null,
    aiModel: env.AI_MODEL ?? null,
    aiDailyMessageCap: env.AI_DAILY_MESSAGE_CAP ?? null,
    paidCallsOff: env.PAID_CALLS_OFF === "1",
    vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
    vapidPrivateKey: env.VAPID_PRIVATE_KEY ?? null,
    vapidSubject: env.VAPID_SUBJECT ?? null,
    turnstileSecretKey: env.TURNSTILE_SECRET_KEY ?? null,
    turnstileSiteKey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null,
    resendApiKey: env.RESEND_API_KEY ?? null,
    emailFrom: env.EMAIL_FROM ?? null,
    jobSecret: env.JOB_SECRET ?? null,
    googleClientId: env.GOOGLE_CLIENT_ID ?? null,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? null,
    studentSignUp: env.STUDENT_SIGN_UP ?? null,
    dailyApiKey: env.DAILY_API_KEY ?? null,
    dailyDomain: env.DAILY_DOMAIN ?? DEFAULT_DAILY_DOMAIN,
  };
}

const RESERVED_DATABASES = new Set(["test", "admin", "local", "config"]);

/** The database name in a mongodb:// link (the path before "?"), or null. Never logs the link. */
function databaseInUri(uri: string | undefined): string | null {
  const match = /^mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]*)/.exec(uri?.trim() ?? "");
  const name = match?.[1] ? decodeURIComponent(match[1]) : "";
  return name || null;
}

let cached: AppEnvConfig | null = null;

/** The process environment, validated on first use. */
export function getEnv(): AppEnvConfig {
  cached ??= loadEnv(process.env);
  return cached;
}
