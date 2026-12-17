import { describe, expect, it } from "vitest";

import { loadEnv, studentSignUpOpen } from "./env";

const productionSecrets = {
  NODE_ENV: "production",
  APP_URL: "https://theadmissionarchitect.com",
  MONGODB_URI: "mongodb+srv://user:pass@cluster0.example.mongodb.net/aa_prod",
  AUTH_SECRET: "x".repeat(32),
  GROQ_API_KEY: "gsk_test",
  TURNSTILE_SECRET_KEY: "turnstile-secret",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "turnstile-site-key",
  TRUST_PROXY_HOPS: "1",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Admission Architect <no-reply@theadmissionarchitect.com>",
  JOB_SECRET: "j".repeat(32),
  DAILY_API_KEY: "daily-test-key-0000",
};

describe("loadEnv (SRD 2.4: secrets server-only, validated with Zod)", () => {
  it("works in development with nothing set (fresh clone, no .env.local)", () => {
    const env = loadEnv({ NODE_ENV: "development" });
    expect(env.appEnv).toBe("development");
    expect(env.appUrl).toBe("http://localhost:3000");
    expect(env.mongodbUri).toBeNull();
    expect(env.authSecret).toBeNull();
    expect(env.trustProxyHops).toBe(0);
  });

  it("KB-05 a blank AI cap counts as unset, not zero", () => {
    expect(loadEnv({ NODE_ENV: "development", AI_DAILY_MESSAGE_CAP: "" }).aiDailyMessageCap).toBeNull();
    expect(loadEnv({ NODE_ENV: "development", AI_DAILY_MESSAGE_CAP: "250" }).aiDailyMessageCap).toBe(250);
  });

  it("2026-11-29: refuses to run staging or production on MongoDB's default \"test\" database", () => {
    const noDb = { ...productionSecrets, MONGODB_URI: "mongodb+srv://user:pass@cluster0.example.mongodb.net/?retryWrites=true" };
    expect(() => loadEnv(noDb)).toThrow(/MONGODB_URI: names no database/);
    expect(() => loadEnv({ ...productionSecrets, MONGODB_URI: "mongodb+srv://user:pass@cluster0.example.mongodb.net/test?w=majority" })).toThrow(/"test"/);
    expect(() => loadEnv({ ...noDb, MONGODB_DB: "test" })).toThrow(/"test"/);
    // MONGODB_DB names the database without editing the secret link.
    expect(loadEnv({ ...noDb, MONGODB_DB: " aa_production " }).mongodbDb).toBe("aa_production");
    expect(loadEnv(productionSecrets).mongodbDb).toBeNull();
    expect(() => loadEnv({ ...noDb, MONGODB_DB: "aa production" })).toThrow(/MONGODB_DB/);
    // Local development keeps working without either.
    expect(loadEnv({ NODE_ENV: "development", MONGODB_URI: "mongodb://localhost:27017" }).mongodbDb).toBeNull();
  });

  it("decision #9: allows a staging password on staging, refuses one on production, and needs 12+ characters", () => {
    expect(() => loadEnv({ ...productionSecrets, APP_ENV: "staging", STAGING_PASSWORD: "long enough staging pw" })).not.toThrow();
    expect(() => loadEnv({ ...productionSecrets, STAGING_PASSWORD: "long enough staging pw" })).toThrow(/STAGING_PASSWORD: must not be set in production/);
    expect(() => loadEnv({ ...productionSecrets, APP_ENV: "staging", STAGING_PASSWORD: "short" })).toThrow(/12 characters/);
  });

  it("accepts a complete production configuration", () => {
    expect(loadEnv(productionSecrets).appEnv).toBe("production");
  });

  it("keeps student sign-up closed outside development and test unless set to open (waitlist-only launch)", () => {
    expect(studentSignUpOpen(loadEnv({ NODE_ENV: "development" }))).toBe(true);
    expect(studentSignUpOpen(loadEnv({ NODE_ENV: "test" }))).toBe(true);
    expect(studentSignUpOpen(loadEnv(productionSecrets))).toBe(false);
    expect(studentSignUpOpen(loadEnv({ ...productionSecrets, APP_ENV: "staging" }))).toBe(false);
    expect(studentSignUpOpen(loadEnv({ ...productionSecrets, STUDENT_SIGN_UP: " Open " }))).toBe(true);
    expect(studentSignUpOpen(loadEnv({ NODE_ENV: "development", STUDENT_SIGN_UP: "closed" }))).toBe(false);
    expect(studentSignUpOpen(loadEnv({ ...productionSecrets, STUDENT_SIGN_UP: "" }))).toBe(false);
    expect(() => loadEnv({ NODE_ENV: "development", STUDENT_SIGN_UP: "yes" })).toThrow(/STUDENT_SIGN_UP/);
  });

  it("requires every secret in staging and production, naming each missing key", () => {
    for (const key of ["MONGODB_URI", "AUTH_SECRET", "GROQ_API_KEY", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "RESEND_API_KEY", "EMAIL_FROM", "JOB_SECRET"]) {
      expect(() => loadEnv({ ...productionSecrets, [key]: undefined }), key).toThrow(new RegExp(key));
    }
    expect(() => loadEnv({ ...productionSecrets, NODE_ENV: "production", APP_ENV: "staging", AUTH_SECRET: undefined })).toThrow(
      /AUTH_SECRET/,
    );
  });

  it("SRD 2.4: while next build prerenders, hidden server secrets don't block it; at run time they are still required", () => {
    // Netlify gives CLI builds masked values for secrets (R92).
    const masked = { ...productionSecrets, APP_ENV: "staging", MONGODB_URI: "****", AUTH_SECRET: "****", JOB_SECRET: "****" };
    const built = loadEnv({ ...masked, NEXT_PHASE: "phase-production-build" });
    expect([built.mongodbUri, built.authSecret, built.jobSecret]).toEqual([null, null, null]);
    expect(built.groqApiKey).toBe("gsk_test");
    expect(() => loadEnv(masked)).toThrow(/MONGODB_URI[\s\S]*AUTH_SECRET|AUTH_SECRET[\s\S]*MONGODB_URI/);
    // Only those (plus DAILY_API_KEY): the rest are still required during the build.
    expect(() => loadEnv({ ...masked, EMAIL_FROM: undefined, NEXT_PHASE: "phase-production-build" })).toThrow(/EMAIL_FROM/);
  });

  it("R139: a Sensitive MONGODB_DB (a placeholder in GitHub builds) doesn't block the build; at run time it is still checked", () => {
    const placeholder = { ...productionSecrets, MONGODB_DB: "[sensitive value hidden]" };
    const built = loadEnv({ ...placeholder, NEXT_PHASE: "phase-production-build" });
    expect(built.mongodbDb ?? null).toBeNull();
    expect(() => loadEnv(placeholder)).toThrow(/MONGODB_DB/);
    expect(loadEnv({ ...productionSecrets, MONGODB_DB: "aa_production" }).mongodbDb).toBe("aa_production");
  });

  it("requires TRUST_PROXY_HOPS of at least 1 in staging and production (otherwise everyone shares one rate limit)", () => {
    expect(() => loadEnv({ ...productionSecrets, TRUST_PROXY_HOPS: undefined })).toThrow(/TRUST_PROXY_HOPS/);
    expect(() => loadEnv({ ...productionSecrets, TRUST_PROXY_HOPS: "0" })).toThrow(/TRUST_PROXY_HOPS/);
    expect(loadEnv(productionSecrets).trustProxyHops).toBe(1);
  });

  it("requires https for APP_URL outside development", () => {
    expect(() => loadEnv({ ...productionSecrets, APP_URL: "http://theadmissionarchitect.com" })).toThrow(/APP_URL/);
  });

  it("rejects a non-MongoDB URI without echoing its value", () => {
    const run = () => loadEnv({ NODE_ENV: "development", MONGODB_URI: "postgres://secret-password@host/db" });
    expect(run).toThrow(/MONGODB_URI/);
    expect(run).not.toThrow(/secret-password/);
  });

  it("trims values before validating them", () => {
    expect(loadEnv({ NODE_ENV: "development", MONGODB_URI: "  mongodb://localhost/aa_dev  " }).mongodbUri).toBe(
      "mongodb://localhost/aa_dev",
    );
  });

  it("refuses a short AUTH_SECRET", () => {
    expect(() => loadEnv({ NODE_ENV: "development", AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
  });

  it("BOOK-05 video: DAILY_API_KEY is required in production only; DAILY_DOMAIN defaults to ours", () => {
    expect(() => loadEnv({ ...productionSecrets, DAILY_API_KEY: undefined })).toThrow(/DAILY_API_KEY: required in production/);
    // Optional in development, test and staging (calls show "not set up here" without it).
    for (const NODE_ENV of ["development", "test"]) expect(loadEnv({ NODE_ENV }).dailyApiKey).toBeNull();
    expect(loadEnv({ ...productionSecrets, APP_ENV: "staging", DAILY_API_KEY: undefined }).dailyApiKey).toBeNull();
    // Not needed while next build prerenders.
    expect(loadEnv({ ...productionSecrets, DAILY_API_KEY: undefined, NEXT_PHASE: "phase-production-build" }).dailyApiKey).toBeNull();
    expect(loadEnv({ NODE_ENV: "development" }).dailyDomain).toBe("admissionarchitect.daily.co");
    expect(loadEnv({ NODE_ENV: "development", DAILY_DOMAIN: " Other-Team.daily.co " }).dailyDomain).toBe("other-team.daily.co");
    for (const bad of ["evil.example.com", "https://admissionarchitect.daily.co", "a.b.daily.co", "daily.co"]) {
      expect(() => loadEnv({ NODE_ENV: "development", DAILY_DOMAIN: bad }), bad).toThrow(/DAILY_DOMAIN/);
    }
  });

  it("never echoes the Daily key in configuration errors", () => {
    const run = () => loadEnv({ ...productionSecrets, DAILY_API_KEY: "super-secret-daily-key", TRUST_PROXY_HOPS: "0" });
    expect(run).toThrow(/TRUST_PROXY_HOPS/);
    expect(run).not.toThrow(/super-secret-daily-key/);
  });

  it("refuses secrets exposed to the browser through NEXT_PUBLIC_", () => {
    for (const name of ["NEXT_PUBLIC_API_KEY", "NEXT_PUBLIC_GROQ_KEY", "NEXT_PUBLIC_AUTH_SECRET", "NEXT_PUBLIC_DB_PASSWORD", "NEXT_PUBLIC_ACCESS_TOKEN"]) {
      expect(() => loadEnv({ NODE_ENV: "development", [name]: "leaked" }), name).toThrow(new RegExp(name));
    }
    // The Turnstile site key is public by design and allowed.
    expect(() => loadEnv({ NODE_ENV: "development", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "public" })).not.toThrow();
  });
});
