import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import {
  resendVerificationDefinition,
  signInDefinition,
  signOutDefinition,
  signUpDefinition,
  verifyEmailDefinition,
} from "@/features/auth/server/auth-flows";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getSessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import type { EmailMessage } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, MINUTE_MS } from "@/lib/time/clock";

import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

let now = new Date("2026-11-19T09:00:00Z");
const outbox: EmailMessage[] = [];
let deps: ServerDeps;

/** Have I Been Pwned and Turnstile, faked: "pwned-password-123" is breached; token "ok-token" passes. */
const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
    const { createHash } = await import("node:crypto");
    const suffix = createHash("sha1").update("pwned-password-123").digest("hex").toUpperCase().slice(5);
    return new Response(`${suffix}:999\nAAAAA:0`);
  }
  if (url.startsWith("https://challenges.cloudflare.com/")) {
    const token = new URLSearchParams(String(init?.body)).get("response");
    return Response.json({ success: token === "ok-token" });
  }
  throw new Error(`unexpected fetch ${url}`);
});

async function call<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
  input: unknown,
  options: { ip?: string; cookie?: string } = {},
) {
  const tasks: (() => Promise<void>)[] = [];
  const jar = createMemoryCookieJar();
  const headers = new Headers({ "user-agent": "vitest", ...(options.cookie ? { cookie: options.cookie } : {}) });
  const outcome = await runGuarded(
    definition,
    input,
    {
      headers,
      meta: { requestId: `req-${Math.random().toString(36).slice(2, 10)}`, ip: options.ip ?? "203.0.113.7", userAgent: "vitest" },
      prepare: () => prepareDatabase(deps),
      cookies: jar,
      defer: (task) => tasks.push(task),
    },
    deps,
  );
  for (const task of tasks) await task();
  return { outcome, jar };
}

const adult = {
  name: "Ayesha Khan",
  email: "ayesha@example.com",
  password: "a long enough passphrase",
  dateOfBirth: "2000-01-15",
  countryCode: "PK",
  acceptTerms: true,
};

function lastLink(to: string): string {
  const message = outbox.filter((m) => m.to === to).at(-1);
  const match = message?.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error(`no verification link sent to ${to}`);
  return match[1];
}

async function registerAndVerify(overrides: Partial<typeof adult> = {}) {
  const person = { ...adult, ...overrides };
  await call(signUpDefinition, person);
  await call(verifyEmailDefinition, { token: lastLink(person.email) });
  return person;
}

function sessionCookie(jar: ReturnType<typeof createMemoryCookieJar>): string {
  return [...jar.values].map(([name, value]) => `${name}=${value}`).join("; ");
}

describe("AUTH-01/02/03 with Better Auth", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
    vi.stubGlobal("fetch", fakeFetch);
    deps = {
      env: {
        appEnv: "test",
        appUrl: "http://localhost:3000",
        trustProxyHops: 0,
        geoHost: null,
        mongodbUri: db.uri,
        authSecret: null,
        groqApiKey: null,
        turnstileSecretKey: null,
        turnstileSiteKey: null,
        resendApiKey: null,
        emailFrom: null, jobSecret: null, googleClientId: null, googleClientSecret: null,
      },
      clock: { now: () => now },
      email: { send: async (message) => void outbox.push(message) },
    };
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.stop();
  });
  beforeEach(async () => {
    outbox.length = 0;
    now = new Date(now.getTime() + DAY_MS); // fresh rate-limit windows per test
    const database = UserModel.db;
    for (const name of ["users", "accounts", "sessions", "emailVerificationTokens", "rateLimits"]) {
      await database.collection(name).deleteMany({});
    }
  });

  describe("AUTH-01 registration", () => {
    it("creates a pending_verification account with an Argon2id hash and sends a link", async () => {
      const { outcome } = await call(signUpDefinition, { ...adult, email: "  Ayesha@Example.com " });
      expect(outcome).toEqual({ ok: true, data: { status: "check_your_email" } });
      const user = await UserModel.findOne({ email: "ayesha@example.com" }).lean();
      expect(user).toMatchObject({ role: "student", status: "pending_verification", emailVerified: false, countryCode: "PK" });
      expect(user?.termsVersion).toBeTruthy();
      const account = await UserModel.db.collection("accounts").findOne({ userId: user?._id });
      expect(account?.password).toMatch(/^\$argon2id\$/);
      expect(outbox.map((m) => m.subject)).toEqual(["Confirm your email address"]);
      expect(outbox[0]!.text).not.toContain("&next=");
    });

    it.each([
      [{ name: "A" }, "name"],
      [{ email: "nope" }, "email"],
      [{ password: "short" }, "password"],
      [{ dateOfBirth: "2014-06-01" }, "dateOfBirth"],
      [{ countryCode: "Pakistan" }, "countryCode"],
      [{ acceptTerms: false }, "acceptTerms"],
      [{ password: "pwned-password-123" }, "password"],
    ])("rejects %j with a field error and creates nothing", async (change, field) => {
      const { outcome } = await call(signUpDefinition, { ...adult, ...change });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.status).toBe(400);
      expect(outcome.error.details.map((d) => d.field)).toContain(field);
      expect(await UserModel.countDocuments()).toBe(0);
    });

    it("the confirmation link remembers the page the student wanted, and ignores other sites", async () => {
      await call(signUpDefinition, { ...adult, next: "/mock-tests/form-1" });
      expect(outbox.at(-1)!.text).toContain("&next=%2Fmock-tests%2Fform-1");
      for (const next of ["https://evil.example", "//evil.example", "/x".repeat(400)]) {
        const { outcome } = await call(signUpDefinition, { ...adult, email: `p${next.length}@example.com`, next });
        expect(outcome.ok, next).toBe(true);
        expect(outbox.at(-1)!.text).not.toContain("next=");
      }
    });

    it("answers identically for an email that already has an account, and tells the owner instead", async () => {
      const first = await call(signUpDefinition, adult);
      outbox.length = 0;
      const second = await call(signUpDefinition, { ...adult, name: "Someone Else", password: "another long password" });
      expect(second.outcome).toEqual(first.outcome);
      expect(await UserModel.countDocuments()).toBe(1);
      expect(outbox.map((m) => m.subject)).toEqual(["Someone tried to sign up with your email"]);
    });

    it("creates one account when the same email signs up many times at once", async () => {
      await UserModel.syncIndexes();
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => call(signUpDefinition, adult, { ip: `198.51.100.${i + 20}` })),
      );
      expect(results.every((r) => r.outcome.ok)).toBe(true);
      expect(await UserModel.countDocuments({ email: adult.email })).toBe(1);
    });

    it("refuses sign-up while student sign-up is closed, before the breach check or any account lookup (waitlist-only launch)", async () => {
      await registerAndVerify();
      outbox.length = 0;
      const env = deps.env;
      env.studentSignUp = "closed";
      try {
        // A new email and an existing one get the same refusal, and nobody is emailed.
        for (const attempt of [{ ...adult, email: "new@example.com" }, adult]) {
          const { outcome } = await call(signUpDefinition, attempt);
          expect(outcome).toMatchObject({ ok: false, status: 403, error: { code: "FORBIDDEN" } });
        }
        expect(await UserModel.countDocuments()).toBe(1);
        expect(outbox).toEqual([]);
      } finally {
        env.studentSignUp = null;
      }
    });

    it("rejects client-supplied role or status (unknown fields)", async () => {
      const { outcome } = await call(signUpDefinition, { ...adult, role: "super_admin" });
      expect(outcome.ok).toBe(false);
    });
  });

  describe("AUTH-02 email verification", () => {
    it("works once; a second use fails", async () => {
      await call(signUpDefinition, adult);
      const token = lastLink(adult.email);
      expect((await call(verifyEmailDefinition, { token })).outcome).toEqual({ ok: true, data: { status: "active" } });
      const again = await call(verifyEmailDefinition, { token });
      expect(!again.outcome.ok && again.outcome.error.details[0]?.code).toBe("invalid_token");
    });

    it("fails after 24 hours", async () => {
      await call(signUpDefinition, adult);
      const token = lastLink(adult.email);
      now = new Date(now.getTime() + DAY_MS + 1000);
      const late = await call(verifyEmailDefinition, { token });
      expect(!late.outcome.ok && late.outcome.error.details[0]?.code).toBe("expired_token");
      expect((await UserModel.findOne({ email: adult.email }).lean())?.status).toBe("pending_verification");
    });

    it("sends under-18s to guardian consent after verifying (SRD 3.3 step 4)", async () => {
      await registerAndVerify({ email: "teen@example.com", dateOfBirth: "2010-01-01" });
      expect((await UserModel.findOne({ email: "teen@example.com" }).lean())?.status).toBe("pending_guardian_consent");
    });

    it("stores only a hash of the link token", async () => {
      await call(signUpDefinition, adult);
      const token = lastLink(adult.email);
      const stored = await UserModel.db.collection("emailVerificationTokens").findOne({});
      expect(stored?._id).not.toBe(token);
      expect(String(stored?._id)).toMatch(/^[0-9a-f]{64}$/);
    });

    it("allows 3 resends an hour; the 4th gets 429, also when sent in parallel", async () => {
      await call(signUpDefinition, adult);
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => call(resendVerificationDefinition, { email: adult.email }, { ip: `198.51.100.${i}` })),
      );
      expect(results.filter((r) => r.outcome.ok)).toHaveLength(3);
      expect(results.filter((r) => !r.outcome.ok && r.outcome.status === 429)).toHaveLength(7);
    });

    it("only the newest link works after a resend", async () => {
      await call(signUpDefinition, adult);
      const oldToken = lastLink(adult.email);
      await call(resendVerificationDefinition, { email: adult.email });
      const old = await call(verifyEmailDefinition, { token: oldToken });
      expect(old.outcome.ok).toBe(false);
      expect((await call(verifyEmailDefinition, { token: lastLink(adult.email) })).outcome.ok).toBe(true);
    });
  });

  describe("AUTH-03 sign-in", () => {
    it("refuses an unverified account, then signs in a verified one with a session cookie", async () => {
      await call(signUpDefinition, adult);
      const early = await call(signInDefinition, { email: adult.email, password: adult.password });
      expect(!early.outcome.ok && early.outcome.error.details[0]?.code).toBe("email_not_verified");

      await call(verifyEmailDefinition, { token: lastLink(adult.email) });
      const { outcome, jar } = await call(signInDefinition, { email: adult.email, password: adult.password });
      expect(outcome).toEqual({ ok: true, data: { status: "signed_in", home: "/dashboard" } });
      const cookie = sessionCookie(jar);
      expect(cookie).toMatch(/^aa\.session_token=/);

      const user = await getSessionUser(new Headers({ cookie }), { deps });
      expect(user).toMatchObject({ role: "student", status: "active" });
    });

    it("gives the same message for an unknown email and a wrong password", async () => {
      await registerAndVerify();
      const unknown = await call(signInDefinition, { email: "nobody@example.com", password: adult.password });
      const wrong = await call(signInDefinition, { email: adult.email, password: "not the password" });
      expect(!unknown.outcome.ok && unknown.outcome.error.message).toBe(!wrong.outcome.ok && wrong.outcome.error.message);
      expect(!wrong.outcome.ok && wrong.outcome.status).toBe(401);
    });

    it("locks the account after 5 wrong passwords: the right one is refused during the lock, with an alert email", async () => {
      await registerAndVerify();
      outbox.length = 0;
      for (let i = 0; i < 5; i += 1) await call(signInDefinition, { email: adult.email, password: `wrong password ${i}` });
      const locked = await call(signInDefinition, { email: adult.email, password: adult.password });
      expect(!locked.outcome.ok && locked.outcome.status).toBe(429);
      expect(outbox.map((m) => m.subject)).toContain("Your account was locked after failed sign-in attempts");

      now = new Date(now.getTime() + 15 * MINUTE_MS + 1000);
      expect((await call(signInDefinition, { email: adult.email, password: adult.password })).outcome.ok).toBe(true);
    });

    it("counts parallel wrong passwords correctly: the lock still applies", async () => {
      await registerAndVerify();
      await Promise.all(
        Array.from({ length: 8 }, (_, i) => call(signInDefinition, { email: adult.email, password: `wrong ${i}` }, { ip: `192.0.2.${i}` })),
      );
      const after = await call(signInDefinition, { email: adult.email, password: adult.password });
      expect(!after.outcome.ok && after.outcome.status).toBe(429);
    });

    it("asks for the CAPTCHA after 20 failures from one IP", async () => {
      await registerAndVerify();
      const ip = "198.18.0.1";
      for (let i = 0; i < 20; i += 1) {
        await call(signInDefinition, { email: `stranger${i}@example.com`, password: "whatever password" }, { ip });
      }
      const blocked = await call(signInDefinition, { email: adult.email, password: adult.password }, { ip });
      expect(!blocked.outcome.ok && blocked.outcome.error.details[0]?.code).toBe("captcha_required");
      const badToken = await call(signInDefinition, { email: adult.email, password: adult.password, turnstileToken: "bad" }, { ip });
      expect(badToken.outcome.ok).toBe(false);
      const passed = await call(signInDefinition, { email: adult.email, password: adult.password, turnstileToken: "ok-token" }, { ip });
      expect(passed.outcome.ok).toBe(true);
    });

    it("RBAC-04: Admin's correct password only opens the two-step code step (tests/integration/mfa.test.ts)", async () => {
      await registerAndVerify();
      await UserModel.updateOne({ email: adult.email }, { $set: { role: "admin" } });
      const { outcome } = await call(signInDefinition, { email: adult.email, password: adult.password });
      expect(outcome).toEqual({ ok: true, data: { status: "mfa_required", step: "enroll" } });
    });

    it("sign-out ends the session", async () => {
      await registerAndVerify();
      const { jar } = await call(signInDefinition, { email: adult.email, password: adult.password });
      const cookie = sessionCookie(jar);
      const out = await call(signOutDefinition, {}, { cookie });
      expect(out.outcome.ok).toBe(true);
      expect(await getSessionUser(new Headers({ cookie }), { deps })).toBeNull();
    });
  });
});
