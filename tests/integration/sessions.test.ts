import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import { signInDefinition, signOutDefinition, signUpDefinition, verifyEmailDefinition } from "@/features/auth/server/auth-flows";
import {
  changePasswordDefinition,
  listDevicesDefinition,
  refreshSessionDefinition,
  requestPasswordResetDefinition,
  resetPasswordDefinition,
  signOutDeviceDefinition,
  signOutEverywhereDefinition,
} from "@/features/auth/server/session-flows";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getSessionUser } from "@/lib/auth/session";
import { peekRateLimit } from "@/lib/rate-limit/rate-limit";
import { UserModel } from "@/lib/auth/user.model";
import type { EmailMessage } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

let now = new Date("2026-11-20T09:00:00Z");
const outbox: EmailMessage[] = [];
let deps: ServerDeps;

vi.stubGlobal(
  "fetch",
  vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
      const { createHash } = await import("node:crypto");
      const suffix = createHash("sha1").update("pwned-password-123").digest("hex").toUpperCase().slice(5);
      return new Response(`${suffix}:999`);
    }
    if (url.startsWith("https://challenges.cloudflare.com/")) {
      return Response.json({ success: new URLSearchParams(String(init?.body)).get("response") === "ok-token" });
    }
    throw new Error(`unexpected fetch ${url}`);
  }),
);

type CallOptions = { ip?: string; cookie?: string; country?: string | null; userAgent?: string };

async function call<TSchema extends z.ZodType, TResult>(definition: GuardDefinition<TSchema, TResult>, input: unknown, options: CallOptions = {}) {
  const tasks: (() => Promise<void>)[] = [];
  const jar = createMemoryCookieJar();
  const userAgent = options.userAgent ?? "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36";
  const headers = new Headers({ "user-agent": userAgent, ...(options.cookie ? { cookie: options.cookie } : {}) });
  const started = performance.now();
  const outcome = await runGuarded(
    definition,
    input,
    {
      headers,
      meta: { requestId: `req-${Math.random().toString(36).slice(2, 10)}`, ip: options.ip ?? "203.0.113.7", userAgent, country: options.country ?? null },
      prepare: () => prepareDatabase(deps),
      cookies: jar,
      defer: (task) => tasks.push(task),
    },
    deps,
  );
  const elapsedMs = performance.now() - started;
  for (const task of tasks) await task();
  return { outcome, jar, elapsedMs };
}

const cookieOf = (jar: ReturnType<typeof createMemoryCookieJar>) => [...jar.values].map(([n, v]) => `${n}=${v}`).join("; ");
const whoIs = (cookie: string, country: string | null = null) => getSessionUser(new Headers({ cookie }), { deps, country });

const person = { name: "Bilal Ahmed", email: "bilal@example.com", password: "a long enough passphrase", dateOfBirth: "1999-05-05", countryCode: "PK", acceptTerms: true };

function lastToken(to: string, path: string): string {
  const message = outbox.filter((m) => m.to === to && m.text.includes(path)).at(-1);
  const match = message?.text.match(/token=([A-Za-z0-9_%-]+)/);
  if (!match?.[1]) throw new Error(`no ${path} link sent to ${to}`);
  return decodeURIComponent(match[1]);
}

async function register(overrides: Partial<typeof person> = {}) {
  const who = { ...person, ...overrides };
  await call(signUpDefinition, who);
  await call(verifyEmailDefinition, { token: lastToken(who.email, "/verify-email") });
  return who;
}

async function signIn(email = person.email, password = person.password, options: CallOptions = {}) {
  const { outcome, jar } = await call(signInDefinition, { email, password }, options);
  if (!outcome.ok) throw new Error(`sign-in failed: ${outcome.error.message}`);
  return cookieOf(jar);
}

describe("AUTH-05/06/07 sessions, devices and reset", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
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
    await db.stop();
  });
  beforeEach(async () => {
    outbox.length = 0;
    now = new Date(now.getTime() + DAY_MS);
    for (const name of ["users", "accounts", "sessions", "verifications", "emailVerificationTokens", "rateLimits", "revokedSessions"]) {
      await UserModel.db.collection(name).deleteMany({});
    }
  });

  describe("AUTH-05 devices and revocation", () => {
    it("lists each signed-in device with label, country and 'this device', never the token", async () => {
      await register();
      const laptop = await signIn(person.email, person.password, { country: "PK" });
      await signIn(person.email, person.password, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1" });
      const { outcome } = await call(listDevicesDefinition, {}, { cookie: laptop, country: "PK" });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.data).toHaveLength(2);
      expect(outcome.data.find((d) => d.current)).toMatchObject({ label: "Chrome on Windows", country: "PK" });
      expect(outcome.data.find((d) => !d.current)?.label).toBe("Safari on iOS");
      expect(JSON.stringify(outcome.data)).not.toMatch(/token/i);
    });

    it("copy a cookie, log out the original: the copy is refused and the owner is emailed once a day", async () => {
      await register();
      const cookie = await signIn();
      const copy = cookie;
      await call(signOutDefinition, {}, { cookie });
      outbox.length = 0;
      expect(await whoIs(copy)).toBeNull();
      expect(await whoIs(copy)).toBeNull();
      expect(outbox.map((m) => m.subject)).toEqual(["Unusual activity on your Admission Architect account"]);
    });

    it("signs out one other device by id, and refuses someone else's device id (404)", async () => {
      await register();
      await register({ email: "other@example.com" });
      const mine = await signIn();
      const phone = await signIn();
      const theirs = await signIn("other@example.com");
      const phoneId = (await whoIs(phone))?.sessionId;
      const theirId = (await whoIs(theirs))?.sessionId;

      const foreign = await call(signOutDeviceDefinition, { sessionId: theirId }, { cookie: mine });
      expect(!foreign.outcome.ok && foreign.outcome.status).toBe(404);
      expect(await whoIs(theirs)).not.toBeNull();

      expect((await call(signOutDeviceDefinition, { sessionId: phoneId }, { cookie: mine })).outcome.ok).toBe(true);
      expect(await whoIs(phone)).toBeNull();
      expect(await whoIs(mine)).not.toBeNull();
    });

    it("AUTH-06: 'sign out of all devices' ends every session, including this one", async () => {
      await register();
      const first = await signIn();
      const second = await signIn();
      const { outcome, jar } = await call(signOutEverywhereDefinition, {}, { cookie: first });
      expect(outcome).toEqual({ ok: true, data: { signedOut: true, sessionsEnded: 2 } });
      expect(jar.values.size).toBe(0);
      expect(await whoIs(first)).toBeNull();
      expect(await whoIs(second)).toBeNull();
    });

    it("doesn't email when a device that was signed out on purpose comes back (it's just refused)", async () => {
      await register();
      const laptop = await signIn();
      const phone = await signIn();
      await call(signOutEverywhereDefinition, {}, { cookie: laptop });
      outbox.length = 0;
      expect(await whoIs(phone)).toBeNull();
      expect(outbox).toHaveLength(0);
    });

    it("ends a session used from a different country and emails the owner", async () => {
      await register();
      const cookie = await signIn(person.email, person.password, { country: "PK" });
      expect(await whoIs(cookie, "PK")).not.toBeNull();
      outbox.length = 0;
      expect(await whoIs(cookie, "GB")).toBeNull();
      expect(await whoIs(cookie, "PK")).toBeNull();
      expect(outbox).toHaveLength(1);
    });

    it("ends a staff session 8 hours after sign-in, however active", async () => {
      await register();
      await UserModel.updateOne({ email: person.email }, { $set: { role: "mentor" } });
      const cookie = await signIn();
      // Mentors need two-step sign-in (R94); these sessions passed it.
      await UserModel.db.collection("sessions").updateMany({}, { $set: { mfaVerifiedAt: now } });
      now = new Date(now.getTime() + 7 * HOUR_MS);
      expect(await whoIs(cookie)).toMatchObject({ role: "mentor" });
      now = new Date(now.getTime() + HOUR_MS + 1000);
      expect(await whoIs(cookie)).toBeNull();
    });

    it("refreshes the cookie with the session's remaining lifetime (R16)", async () => {
      await register();
      const cookie = await signIn();
      const { outcome, jar } = await call(refreshSessionDefinition, {}, { cookie });
      expect(outcome).toEqual({ ok: true, data: { refreshed: true } });
      expect(cookieOf(jar)).toBe(cookie);
    });
  });

  describe("change password (session rotation)", () => {
    it("refuses a wrong current password, then rotates: every old session ends and this device gets a new one", async () => {
      await register();
      const here = await signIn();
      const elsewhere = await signIn();
      const wrong = await call(changePasswordDefinition, { currentPassword: "not my password", newPassword: "a brand new passphrase" }, { cookie: here });
      expect(!wrong.outcome.ok && wrong.outcome.error.details[0]?.field).toBe("currentPassword");

      const { outcome, jar } = await call(changePasswordDefinition, { currentPassword: person.password, newPassword: "a brand new passphrase" }, { cookie: here });
      expect(outcome).toEqual({ ok: true, data: { changed: true } });
      expect(await whoIs(here)).toBeNull();
      expect(await whoIs(elsewhere)).toBeNull();
      expect(await whoIs(cookieOf(jar))).not.toBeNull();
      await expect(signIn(person.email, "a brand new passphrase")).resolves.toBeTruthy();
    });

    it("refuses a breached new password", async () => {
      await register();
      const here = await signIn();
      const { outcome } = await call(changePasswordDefinition, { currentPassword: person.password, newPassword: "pwned-password-123" }, { cookie: here });
      expect(!outcome.ok && outcome.error.details[0]?.code).toBe("password_breached");
    });
  });

  it("QA #35: login returns to the page asked for, only when it's safe for the role", async () => {
    await register();
    const login = (next: string) => call(signInDefinition, { email: person.email, password: person.password, next });
    expect((await login("/university-finder?country=GB")).outcome).toMatchObject({ ok: true, data: { status: "signed_in", home: "/university-finder?country=GB" } });
    expect((await login("https://evil.example/")).outcome).toMatchObject({ ok: true, data: { home: "/dashboard" } });
    expect((await login("//evil.example")).outcome).toMatchObject({ ok: true, data: { home: "/dashboard" } });
    expect((await login("/admin/users")).outcome).toMatchObject({ ok: true, data: { home: "/dashboard" } });
  });

  describe("AUTH-07 password reset", () => {
    it("requires the security check", async () => {
      const { outcome } = await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "bad" });
      expect(!outcome.ok && outcome.error.details[0]?.code).toBe("captcha_required");
    });

    it("answers identically for known and unknown emails, within ±100 ms", async () => {
      await register();
      const known: number[] = [];
      const unknown: number[] = [];
      for (let i = 0; i < 3; i += 1) {
        const a = await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" }, { ip: `198.51.100.${i}` });
        const b = await call(requestPasswordResetDefinition, { email: `nobody${i}@example.com`, turnstileToken: "ok-token" }, { ip: `198.51.100.${i + 10}` });
        expect(a.outcome).toEqual(b.outcome);
        known.push(a.elapsedMs);
        unknown.push(b.elapsedMs);
      }
      const median = (values: number[]) => [...values].sort((x, y) => x - y)[1] ?? 0;
      expect(Math.abs(median(known) - median(unknown))).toBeLessThan(100);
      expect(outbox.filter((m) => m.subject === "Reset your password")).toHaveLength(3);
    });

    it("works once, ends every session, and the new password signs in", async () => {
      await register();
      const before = await signIn();
      await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" });
      const token = lastToken(person.email, "/reset-password");
      // Decision #7: the token is after "#", so browsers never send it to the server or its logs.
      const link = outbox.filter((m) => m.subject === "Reset your password").at(-1)?.text ?? "";
      expect(link).toMatch(/\/reset-password#token=/);
      expect(link).not.toContain("/reset-password?token=");
      expect((await call(resetPasswordDefinition, { token, newPassword: "another fine passphrase" })).outcome.ok).toBe(true);
      expect(await whoIs(before)).toBeNull();
      const again = await call(resetPasswordDefinition, { token, newPassword: "yet another passphrase" });
      expect(!again.outcome.ok && again.outcome.error.details[0]?.code).toBe("invalid_token");
      await expect(signIn(person.email, "another fine passphrase")).resolves.toBeTruthy();
    });

    it("lifts the login lock, since the lockout email tells people to reset", async () => {
      await register();
      for (let i = 0; i < 5; i += 1) await call(signInDefinition, { email: person.email, password: `wrong ${i}` });
      await expect(signIn()).rejects.toThrow(/Too many failed attempts/);
      await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" });
      await call(resetPasswordDefinition, { token: lastToken(person.email, "/reset-password"), newPassword: "another fine passphrase" });
      await expect(signIn(person.email, "another fine passphrase")).resolves.toBeTruthy();
    });

    it("QA #1 / AUTH-07: after a reset, one wrong password doesn't re-lock the account", async () => {
      await register();
      for (let i = 0; i < 5; i += 1) await call(signInDefinition, { email: person.email, password: `wrong ${i}` });
      await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" });
      await call(resetPasswordDefinition, { token: lastToken(person.email, "/reset-password"), newPassword: "another fine passphrase" });
      const typo = await call(signInDefinition, { email: person.email, password: "another fine passphrse" });
      expect(typo.outcome).toMatchObject({ ok: false, status: 401 });
      await expect(signIn(person.email, "another fine passphrase")).resolves.toBeTruthy();
    });

    it("QA #1: after a reset it takes 5 new wrong passwords to lock again; the per-IP count is kept", async () => {
      await register();
      const ipRule = { limit: 20, windowMs: 15 * 60 * 1000 };
      for (let i = 0; i < 5; i += 1) await call(signInDefinition, { email: person.email, password: `wrong ${i}` });
      await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" });
      await call(resetPasswordDefinition, { token: lastToken(person.email, "/reset-password"), newPassword: "another fine passphrase" });
      expect(await peekRateLimit("auth.login-failed.ip", "203.0.113.7", ipRule, { now: () => now })).toBe(5);
      for (let i = 0; i < 4; i += 1) await call(signInDefinition, { email: person.email, password: `again ${i}` });
      await expect(signIn(person.email, "another fine passphrase")).resolves.toBeTruthy();
      await call(signInDefinition, { email: person.email, password: "fifth wrong" });
      await expect(signIn(person.email, "another fine passphrase")).rejects.toThrow(/Too many failed attempts/);
    });

    it("refuses an expired link (30 minutes) and a breached new password", async () => {
      await register();
      await call(requestPasswordResetDefinition, { email: person.email, turnstileToken: "ok-token" });
      const token = lastToken(person.email, "/reset-password");
      const breached = await call(resetPasswordDefinition, { token, newPassword: "pwned-password-123" });
      expect(!breached.outcome.ok && breached.outcome.error.details[0]?.code).toBe("password_breached");
      // Better Auth checks reset expiry against real time: age the stored record instead.
      await UserModel.db.collection("verifications").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const late = await call(resetPasswordDefinition, { token, newPassword: "another fine passphrase" });
      expect(!late.outcome.ok && late.outcome.error.details[0]?.code).toBe("invalid_token");
    });

    it("confirms an unverified email, since the reset proves the person owns it", async () => {
      await call(signUpDefinition, { ...person, email: "late@example.com" });
      await call(requestPasswordResetDefinition, { email: "late@example.com", turnstileToken: "ok-token" });
      await call(resetPasswordDefinition, { token: lastToken("late@example.com", "/reset-password"), newPassword: "another fine passphrase" });
      expect((await UserModel.findOne({ email: "late@example.com" }).lean())?.status).toBe("active");
    });

    it("allows 3 reset emails per address per hour; the 4th gets 429, for unknown addresses too", async () => {
      await register();
      for (const email of [person.email, "nobody@example.com"]) {
        const results = [];
        for (let i = 0; i < 4; i += 1) {
          results.push(await call(requestPasswordResetDefinition, { email, turnstileToken: "ok-token" }, { ip: `198.51.100.${i + (email === person.email ? 30 : 40)}` }));
        }
        expect(results.map((r) => (r.outcome.ok ? 200 : r.outcome.status))).toEqual([200, 200, 200, 429]);
      }
    });
  });

  describe("staff rules and per-user limits (code review 2026-11-20)", () => {
    it("the device list hides staff sessions past 8 hours and cleans them up", async () => {
      await register();
      await UserModel.updateOne({ email: person.email }, { $set: { role: "mentor" } });
      await signIn();
      now = new Date(now.getTime() + 7 * HOUR_MS);
      const later = await signIn();
      // Mentors need two-step sign-in (R94); these sessions passed it.
      await UserModel.db.collection("sessions").updateMany({}, { $set: { mfaVerifiedAt: now } });
      now = new Date(now.getTime() + HOUR_MS + 1000);
      const { outcome } = await call(listDevicesDefinition, {}, { cookie: later });
      expect(outcome.ok && outcome.data.map((d) => d.current)).toEqual([true]);
      const user = await UserModel.findOne({ email: person.email }).lean();
      expect(await UserModel.db.collection("sessions").countDocuments({ userId: user?._id })).toBe(1);
    });

    it("changing password doesn't restart a staff member's 8-hour limit", async () => {
      await register();
      await UserModel.updateOne({ email: person.email }, { $set: { role: "mentor" } });
      const cookie = await signIn();
      // Mentors need two-step sign-in (R94); these sessions passed it.
      await UserModel.db.collection("sessions").updateMany({}, { $set: { mfaVerifiedAt: now } });
      now = new Date(now.getTime() + 7 * HOUR_MS);
      const { jar } = await call(changePasswordDefinition, { currentPassword: person.password, newPassword: "a brand new passphrase" }, { cookie });
      const fresh = cookieOf(jar);
      expect(await whoIs(fresh)).not.toBeNull();
      now = new Date(now.getTime() + HOUR_MS + 1000);
      expect(await whoIs(fresh)).toBeNull();
    });

    it("ADM-01: an admin session idle for 31 minutes needs a new sign-in", async () => {
      await register();
      const cookie = await signIn();
      await UserModel.updateOne({ email: person.email }, { $set: { role: "admin" } });
      // An admin session counts only once its two-step code was checked (RBAC-04).
      await UserModel.db.collection("sessions").updateMany({}, { $set: { mfaVerifiedAt: now } });
      now = new Date(now.getTime() + 10 * 60_000);
      expect(await whoIs(cookie)).toMatchObject({ role: "admin" });
      now = new Date(now.getTime() + 31 * 60_000);
      expect(await whoIs(cookie)).toBeNull();
    });

    it("device sign-out limits are per user, not shared by everyone behind one IP", async () => {
      await register();
      await register({ email: "neighbour@example.com" });
      const mine = await signIn();
      const theirs = await signIn("neighbour@example.com");
      for (let i = 0; i < 30; i += 1) await call(signOutDeviceDefinition, { sessionId: `missing-${i}` }, { cookie: mine });
      const mine31 = await call(signOutDeviceDefinition, { sessionId: "missing-x" }, { cookie: mine });
      expect(!mine31.outcome.ok && mine31.outcome.status).toBe(429);
      const theirsFirst = await call(signOutDeviceDefinition, { sessionId: "missing-y" }, { cookie: theirs });
      expect(!theirsFirst.outcome.ok && theirsFirst.outcome.status).toBe(404);
    });
  });

  describe("limits and role changes", () => {
    it("change password: 5 attempts per 15 minutes, then 429 even with the right password", async () => {
      await register();
      const here = await signIn();
      for (let i = 0; i < 5; i += 1) {
        await call(changePasswordDefinition, { currentPassword: `wrong ${i}`, newPassword: "a brand new passphrase" }, { cookie: here });
      }
      const sixth = await call(changePasswordDefinition, { currentPassword: person.password, newPassword: "a brand new passphrase" }, { cookie: here });
      expect(!sixth.outcome.ok && sixth.outcome.status).toBe(429);
    });

    it("a role change ends every session (SRD 3.2), recorded as revoked without warning the owner", async () => {
      await register();
      const first = await signIn();
      const second = await signIn();
      const user = await whoIs(first);
      const { revokeSessions } = await import("@/lib/auth/revoked-sessions");
      expect(await revokeSessions(user?.id ?? "", "role_change", deps.clock)).toBe(2);
      outbox.length = 0;
      expect(await whoIs(first)).toBeNull();
      expect(await whoIs(second)).toBeNull();
      expect(outbox).toHaveLength(0);
    });
  });
});
