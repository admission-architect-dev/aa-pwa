import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { signInDefinition, signUpDefinition, verifyEmailDefinition } from "@/features/auth/server/auth-flows";
import { confirmMfaEnrollmentDefinition, startMfaEnrollmentDefinition, verifyMfaDefinition } from "@/features/auth/server/mfa-flows";
import { changePasswordDefinition } from "@/features/auth/server/session-flows";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { homePathFor } from "@/lib/auth/session-policy";
import { base32Decode, totpCode } from "@/lib/auth/totp";
import { UserModel } from "@/lib/auth/user.model";
import type { EmailMessage } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, MINUTE_MS } from "@/lib/time/clock";

import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.stubGlobal(
  "fetch",
  vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.pwnedpasswords.com/range/")) return new Response("");
    throw new Error(`unexpected fetch ${url}`);
  }),
);

let now = new Date("2026-11-20T09:00:00Z");
const outbox: EmailMessage[] = [];
let deps: ServerDeps;

async function call<TSchema extends z.ZodType, TResult>(definition: GuardDefinition<TSchema, TResult>, input: unknown, cookie?: string) {
  const tasks: (() => Promise<void>)[] = [];
  const jar = createMemoryCookieJar();
  const outcome = await runGuarded(
    definition,
    input,
    {
      headers: new Headers({ "user-agent": "vitest", ...(cookie ? { cookie } : {}) }),
      meta: { requestId: `req-${Math.random().toString(36).slice(2, 10)}`, ip: "203.0.113.20", userAgent: "vitest", country: null },
      prepare: () => prepareDatabase(deps),
      cookies: jar,
      defer: (task) => tasks.push(task),
    },
    deps,
  );
  for (const task of tasks) await task();
  return { outcome, jar };
}

const cookieOf = (jar: ReturnType<typeof createMemoryCookieJar>) => [...jar.values].map(([n, v]) => `${n}=${v}`).join("; ");
const admin = { name: "Haider Admin", email: "haider@example.com", password: "a long enough passphrase", dateOfBirth: "1985-05-05", countryCode: "PK", acceptTerms: true };
const currentStep = () => Math.floor(now.getTime() / 1000 / 30);
const codeFor = (setupKey: string, step = currentStep()) => totpCode(base32Decode(setupKey), step);
const sessions = () => UserModel.db.collection("sessions").countDocuments();

async function createStaff(role: "admin" | "super_admin" | "student" | "mentor" | "partner" = "admin") {
  await call(signUpDefinition, admin);
  const message = outbox.find((m) => m.to === admin.email && m.text.includes("/verify-email"));
  const token = decodeURIComponent(message?.text.match(/token=([A-Za-z0-9_%-]+)/)?.[1] ?? "");
  await call(verifyEmailDefinition, { token });
  await UserModel.updateOne({ email: admin.email }, { $set: { role } });
}

async function passwordStep() {
  const { outcome, jar } = await call(signInDefinition, { email: admin.email, password: admin.password });
  if (!outcome.ok) throw new Error(`sign-in failed: ${outcome.error.message}`);
  return { data: outcome.data, cookie: cookieOf(jar) };
}

/** Password step + enrolment; returns the setup key and recovery codes. */
async function enrol() {
  const { cookie } = await passwordStep();
  const start = await call(startMfaEnrollmentDefinition, {}, cookie);
  if (!start.outcome.ok) throw new Error(start.outcome.error.message);
  const { setupKey } = start.outcome.data;
  const confirm = await call(confirmMfaEnrollmentDefinition, { code: codeFor(setupKey) }, cookie);
  if (!confirm.outcome.ok) throw new Error(confirm.outcome.error.message);
  return { setupKey, recoveryCodes: confirm.outcome.data.recoveryCodes, cookie };
}

const probe = (access: GuardDefinition<z.ZodObject, unknown>["access"]) =>
  ({ name: "test.probe", access, input: z.object({}), handler: async () => ({ reached: true }) }) satisfies GuardDefinition<z.ZodObject, { reached: boolean }>;

describe("RBAC-04 two-step login for Admin and Super Admin", () => {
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
        emailFrom: null, jobSecret: null,
        googleClientId: null,
        googleClientSecret: null,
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
    for (const name of ["users", "accounts", "sessions", "verifications", "emailVerificationTokens", "rateLimits", "revokedSessions", "mfaFactors"]) {
      await UserModel.db.collection(name).deleteMany({});
    }
  });

  it("Attempt admin login with correct password but no TOTP; access denied", async () => {
    await createStaff("admin");
    const { data, cookie } = await passwordStep();
    expect(data).toEqual({ status: "mfa_required", step: "enroll" });
    expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
    expect((await call(probe({ kind: "permission", permission: "audit:read" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
    expect((await call(probe({ kind: "mfa-pending" }), {}, cookie)).outcome).toMatchObject({ ok: true });
  });

  it("Super Admin login without TOTP is refused", async () => {
    await createStaff("super_admin");
    const { cookie } = await passwordStep();
    expect((await call(probe({ kind: "permission", permission: "role:assign" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
  });

  it("leaves everyone else's sign-in unchanged", async () => {
    await createStaff("student");
    const { data } = await passwordStep();
    expect(data).toEqual({ status: "signed_in", home: homePathFor("student") });
  });

  it("R94: a mentor needs the authenticator code before seeing any leads (owner decision 2026-11-28)", async () => {
    await createStaff("mentor");
    const { data, cookie } = await passwordStep();
    expect(data).toEqual({ status: "mfa_required", step: "enroll" });
    expect((await call(probe({ kind: "permission", permission: "lead:read" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
  });

  it("partners still sign in with a password only", async () => {
    await createStaff("partner");
    const { data } = await passwordStep();
    expect(data).toEqual({ status: "signed_in", home: homePathFor("partner") });
  });

  it("enrols with a valid code: hashed recovery codes, sealed secret, email and audit", async () => {
    await createStaff("admin");
    const { setupKey, recoveryCodes, cookie } = await enrol();
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    expect((await call(probe({ kind: "permission", permission: "audit:read" }), {}, cookie)).outcome).toMatchObject({ ok: true });

    const user = await UserModel.findOne({ email: admin.email }).lean();
    const factor = await UserModel.db.collection("mfaFactors").findOne({ _id: user?._id as never });
    expect(JSON.stringify(factor)).not.toContain(setupKey);
    for (const code of recoveryCodes) expect(JSON.stringify(factor)).not.toContain(code);
    expect(factor?.recoveryCodes).toHaveLength(10);
    expect(outbox.some((m) => m.to === admin.email && /two-step login is on/i.test(m.subject))).toBe(true);
    expect(await UserModel.db.collection("auditLog").countDocuments({ targetId: user?._id, action: "auth.mfa_enabled" })).toBe(1);
  });

  it("refuses a wrong enrolment code and stays pending", async () => {
    await createStaff("admin");
    const { cookie } = await passwordStep();
    await call(startMfaEnrollmentDefinition, {}, cookie);
    const { outcome } = await call(confirmMfaEnrollmentDefinition, { code: "000000" }, cookie);
    expect(outcome).toMatchObject({ ok: false, status: 400, error: { details: [{ field: "code", code: "invalid_code" }] } });
    expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
  });

  it("can't start enrolment again once two-step login is on", async () => {
    await createStaff("admin");
    await enrol();
    const { data, cookie } = await passwordStep();
    expect(data).toEqual({ status: "mfa_required", step: "verify" });
    expect((await call(startMfaEnrollmentDefinition, {}, cookie)).outcome).toMatchObject({ ok: false, status: 403 });
  });

  it("verifies a later sign-in with the authenticator code, and refuses the same code twice", async () => {
    await createStaff("admin");
    const { setupKey } = await enrol();
    now = new Date(now.getTime() + 5 * MINUTE_MS);
    const code = codeFor(setupKey);

    const first = await passwordStep();
    expect((await call(verifyMfaDefinition, { code }, first.cookie)).outcome).toEqual({ ok: true, data: { home: homePathFor("admin") } });
    expect((await call(probe({ kind: "authenticated" }), {}, first.cookie)).outcome).toMatchObject({ ok: true });

    const second = await passwordStep();
    expect((await call(verifyMfaDefinition, { code }, second.cookie)).outcome).toMatchObject({ ok: false, status: 400 });
  });

  it("accepts each recovery code once, stores them hashed and emails the owner", async () => {
    await createStaff("admin");
    const { recoveryCodes } = await enrol();
    const code = recoveryCodes[0] ?? "";

    const first = await passwordStep();
    expect((await call(verifyMfaDefinition, { recoveryCode: code.toLowerCase() }, first.cookie)).outcome).toMatchObject({ ok: true });
    expect(outbox.some((m) => m.to === admin.email && /recovery code/i.test(m.subject))).toBe(true);

    const second = await passwordStep();
    expect((await call(verifyMfaDefinition, { recoveryCode: code }, second.cookie)).outcome).toMatchObject({ ok: false, status: 400 });
  });

  describe("R40: AUTH_SECRET changed, so saved authenticator keys can't be read (new Vercel account, 17 Dec 2026)", () => {
    const withSecret = (authSecret: string | null) => {
      deps = { ...deps, env: { ...deps.env, authSecret } };
    };
    afterEach(() => withSecret(null));

    it("a code gets a clear next step instead of 'Something went wrong', and isn't counted as a wrong code", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      withSecret("old-secret-old-secret-old-secret-1");
      await createStaff("super_admin");
      const { setupKey } = await enrol();
      withSecret("new-secret-new-secret-new-secret-2");
      now = new Date(now.getTime() + 5 * MINUTE_MS);

      const { cookie } = await passwordStep();
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const { outcome } = await call(verifyMfaDefinition, { code: codeFor(setupKey) }, cookie);
        expect(outcome).toMatchObject({ ok: false, status: 422, error: { message: expect.stringContaining("recovery code") } });
      }
      // Never a way in: the password alone must not reset the second step.
      expect((await call(startMfaEnrollmentDefinition, {}, cookie)).outcome).toMatchObject({ ok: false });
      expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: false });
      expect(errors.mock.calls.flat().join(" ")).toContain("auth.mfa_key_unreadable");
      errors.mockRestore();
    });

    it("a recovery code leads to setting up again: the old key goes, and the new one works", async () => {
      withSecret("old-secret-old-secret-old-secret-1");
      await createStaff("super_admin");
      const { recoveryCodes } = await enrol();
      withSecret("new-secret-new-secret-new-secret-2");
      now = new Date(now.getTime() + 5 * MINUTE_MS);

      const { cookie } = await passwordStep();
      expect((await call(verifyMfaDefinition, { recoveryCode: "WRONG-CODES" }, cookie)).outcome).toMatchObject({ ok: false, status: 400 });
      expect((await call(verifyMfaDefinition, { recoveryCode: recoveryCodes[0] }, cookie)).outcome).toEqual({ ok: true, data: { home: "/two-step" } });
      // Not signed in until the new app code is confirmed.
      expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: false });
      const start = await call(startMfaEnrollmentDefinition, {}, cookie);
      if (!start.outcome.ok) throw new Error(start.outcome.error.message);
      const { setupKey } = start.outcome.data;
      expect((await call(confirmMfaEnrollmentDefinition, { code: codeFor(setupKey) }, cookie)).outcome).toMatchObject({ ok: true });
      expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: true });

      now = new Date(now.getTime() + 5 * MINUTE_MS);
      const next = await passwordStep();
      expect((await call(verifyMfaDefinition, { code: codeFor(setupKey) }, next.cookie)).outcome).toMatchObject({ ok: true });
    });

    it("owner lockout (no recovery codes): removing the mfaFactors record by hand leads to a fresh set-up", async () => {
      withSecret("old-secret-old-secret-old-secret-1");
      await createStaff("super_admin");
      await enrol();
      withSecret("new-secret-new-secret-new-secret-2");
      now = new Date(now.getTime() + 5 * MINUTE_MS);
      const user = await UserModel.findOne({ email: admin.email }).lean();
      const removed = await UserModel.db.collection<{ _id: string }>("mfaFactors").deleteOne({ _id: user!._id });
      expect(removed.deletedCount).toBe(1);

      const { data, cookie } = await passwordStep();
      expect(data).toMatchObject({ status: "mfa_required", step: "enroll" });
      const start = await call(startMfaEnrollmentDefinition, {}, cookie);
      if (!start.outcome.ok) throw new Error(start.outcome.error.message);
      expect((await call(confirmMfaEnrollmentDefinition, { code: codeFor(start.outcome.data.setupKey) }, cookie)).outcome).toMatchObject({ ok: true });
      expect((await call(probe({ kind: "authenticated" }), {}, cookie)).outcome).toMatchObject({ ok: true });
    });

    it("a half-finished set-up starts over with a new key", async () => {
      withSecret("old-secret-old-secret-old-secret-1");
      await createStaff("admin");
      const before = await passwordStep();
      const first = await call(startMfaEnrollmentDefinition, {}, before.cookie);
      withSecret("new-secret-new-secret-new-secret-2");
      const { cookie } = await passwordStep();
      const again = await call(startMfaEnrollmentDefinition, {}, cookie);
      if (!first.outcome.ok || !again.outcome.ok) throw new Error("set-up didn't start");
      expect(again.outcome.data.setupKey).not.toBe(first.outcome.data.setupKey);
      expect((await call(confirmMfaEnrollmentDefinition, { code: codeFor(again.outcome.data.setupKey) }, cookie)).outcome).toMatchObject({ ok: true });
    });
  });

  it("needs exactly one of code or recovery code", async () => {
    await createStaff("admin");
    await enrol();
    const { cookie } = await passwordStep();
    expect((await call(verifyMfaDefinition, {}, cookie)).outcome).toMatchObject({ ok: false, status: 400 });
    expect((await call(verifyMfaDefinition, { code: "123456", recoveryCode: "ABCDE-FGHIJ" }, cookie)).outcome).toMatchObject({ ok: false, status: 400 });
  });

  it("ends the pending session after 5 wrong codes and locks the account (AUTH-03)", async () => {
    await createStaff("admin");
    await enrol();
    const { cookie } = await passwordStep();
    for (let attempt = 0; attempt < 5; attempt += 1) await call(verifyMfaDefinition, { code: "000000" }, cookie);
    expect((await call(probe({ kind: "mfa-pending" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
    const again = await call(signInDefinition, { email: admin.email, password: admin.password });
    expect(again.outcome).toMatchObject({ ok: false, status: 429 });
  });

  it("keeps a verified Admin signed in after changing their password (the new session stays verified)", async () => {
    await createStaff("admin");
    const { cookie } = await enrol();
    const { outcome, jar } = await call(changePasswordDefinition, { currentPassword: admin.password, newPassword: "another long passphrase" }, cookie);
    expect(outcome.ok).toBe(true);
    expect((await call(probe({ kind: "authenticated" }), {}, cookieOf(jar))).outcome).toMatchObject({ ok: true });
  });

  it("review fix: wrong codes are limited per account, not per session (no guessing across many logins)", async () => {
    await createStaff("admin");
    const { setupKey } = await enrol();
    now = new Date(now.getTime() + 5 * MINUTE_MS);
    const logins = [await passwordStep(), await passwordStep(), await passwordStep()];
    for (const login of logins) {
      await call(verifyMfaDefinition, { code: "000000" }, login.cookie);
      await call(verifyMfaDefinition, { code: "111111" }, login.cookie);
    }
    // 6 wrong codes spread over 3 logins: even the right code, on a login still open, is refused.
    const stillOpen = logins[0]?.cookie ?? "";
    expect((await call(verifyMfaDefinition, { code: codeFor(setupKey) }, stillOpen)).outcome).toMatchObject({ ok: false, status: 429 });
    expect((await call(probe({ kind: "authenticated" }), {}, stillOpen)).outcome).toMatchObject({ ok: false, status: 401 });
  });

  it("review fix: a locked account can't use a pending session it opened before the lock", async () => {
    await createStaff("admin");
    const { setupKey } = await enrol();
    now = new Date(now.getTime() + 5 * MINUTE_MS);
    const early = await passwordStep();
    const other = await passwordStep();
    for (let attempt = 0; attempt < 5; attempt += 1) await call(verifyMfaDefinition, { code: "000000" }, other.cookie);
    expect((await call(verifyMfaDefinition, { code: codeFor(setupKey) }, early.cookie)).outcome).toMatchObject({ ok: false, status: 429 });
  });

  it("review fix: reloading the setup page keeps the same setup key", async () => {
    await createStaff("admin");
    const { cookie } = await passwordStep();
    const first = await call(startMfaEnrollmentDefinition, {}, cookie);
    const second = await call(startMfaEnrollmentDefinition, {}, cookie);
    expect(first.outcome.ok && second.outcome.ok && first.outcome.data.setupKey === second.outcome.data.setupKey).toBe(true);
  });

  it("R148: two set-up requests at the same moment show the same key, and it works", async () => {
    await createStaff("admin");
    const { cookie } = await passwordStep();
    const starts = await Promise.all(Array.from({ length: 4 }, () => call(startMfaEnrollmentDefinition, {}, cookie)));
    const keys = starts.map(({ outcome }) => (outcome.ok ? outcome.data.setupKey : `failed: ${outcome.error.message}`));
    expect(new Set(keys).size).toBe(1);
    expect((await call(confirmMfaEnrollmentDefinition, { code: codeFor(keys[0]!) }, cookie)).outcome).toMatchObject({ ok: true });
  });

  it("review fix: wrong two-step codes are audited as such and the email says the password was right", async () => {
    await createStaff("admin");
    await enrol();
    const { cookie } = await passwordStep();
    for (let attempt = 0; attempt < 5; attempt += 1) await call(verifyMfaDefinition, { code: "000000" }, cookie);
    const user = await UserModel.findOne({ email: admin.email }).lean();
    expect(await UserModel.db.collection("auditLog").countDocuments({ targetId: user?._id, action: "auth.mfa_failed" })).toBe(5);
    const lockEmail = outbox.find((m) => m.to === admin.email && /locked/i.test(m.subject));
    expect(lockEmail?.text).toMatch(/password was entered correctly/i);
    expect(lockEmail?.text).toMatch(/change your password/i);
  });

  it("ends a pending session that isn't verified within 10 minutes", async () => {
    await createStaff("admin");
    await enrol();
    const { cookie } = await passwordStep();
    now = new Date(now.getTime() + 11 * MINUTE_MS);
    expect((await call(probe({ kind: "mfa-pending" }), {}, cookie)).outcome).toMatchObject({ ok: false, status: 401 });
    expect(await sessions()).toBe(1); // only the enrolment session; the pending one was ended
  });
});
