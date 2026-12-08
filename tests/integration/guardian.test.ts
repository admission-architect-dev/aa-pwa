import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { signInDefinition, signUpDefinition, verifyEmailDefinition } from "@/features/auth/server/auth-flows";
import {
  approveGuardianConsentDefinition,
  declineGuardianConsentDefinition,
  guardianInviteInfoDefinition,
  inviteGuardianDefinition,
} from "@/features/auth/server/guardian-flows";
import { GUARDIAN_POLICY_VERSION } from "@/config/legal";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import { UserModel } from "@/lib/auth/user.model";
import type { EmailMessage } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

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

let now = new Date("2026-11-21T09:00:00Z");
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
      meta: { requestId: `req-${Math.random().toString(36).slice(2, 10)}`, ip: "203.0.113.30", userAgent: "vitest", country: null },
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
const minor = { name: "Ali Khan", email: "ali@example.com", password: "a long enough passphrase", dateOfBirth: "2010-03-03", countryCode: "PK", acceptTerms: true };
const parentDetails = { name: "Sara Khan", password: "parent long passphrase", dateOfBirth: "1980-01-01", countryCode: "PK", acceptTerms: true };

function linkSentTo(to: string, path: string): string {
  const message = outbox.filter((m) => m.to === to && m.text.includes(path)).at(-1);
  const token = message?.text.match(/token=([A-Za-z0-9_%-]+)/)?.[1];
  if (!token) throw new Error(`no ${path} link sent to ${to}`);
  return decodeURIComponent(token);
}

async function register(person: typeof minor) {
  await call(signUpDefinition, person);
  await call(verifyEmailDefinition, { token: linkSentTo(person.email, "/verify-email") });
}

async function signIn(email: string, password: string) {
  const { outcome, jar } = await call(signInDefinition, { email, password });
  if (!outcome.ok) throw new Error(`sign-in failed: ${outcome.error.message}`);
  return cookieOf(jar);
}

async function minorSignedIn() {
  await register(minor);
  return signIn(minor.email, minor.password);
}

async function invite(cookie: string, guardianEmail = "sara@example.com") {
  const { outcome } = await call(inviteGuardianDefinition, { guardianEmail }, cookie);
  if (!outcome.ok) throw new Error(outcome.error.message);
  return linkSentTo(guardianEmail, "/guardian-consent");
}

const paidThing = {
  name: "test.checkout",
  access: { kind: "authenticated" },
  input: z.object({}),
  handler: async (_input, ctx) => {
    if (ctx.user) await assertGuardianConsent(ctx.user, ctx.deps);
    return { checkedOut: true };
  },
} satisfies GuardDefinition<z.ZodObject, { checkedOut: boolean }>;

const whoAmI = {
  name: "test.who_am_i",
  access: { kind: "authenticated" },
  input: z.object({}),
  handler: async (_input, ctx) => ({ status: ctx.user?.status ?? null }),
} satisfies GuardDefinition<z.ZodObject, { status: string | null }>;

describe("AUTH-08 guardian consent for under-18 students", () => {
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
    for (const name of ["users", "accounts", "sessions", "verifications", "emailVerificationTokens", "rateLimits", "revokedSessions", "guardianInvites", "guardianLinks"]) {
      await UserModel.db.collection(name).deleteMany({});
    }
  });

  describe("policy guard", () => {
    it("Under-18 user without consent calls checkout: 403 CONSENT_REQUIRED", async () => {
      const cookie = await minorSignedIn();
      expect((await call(paidThing, {}, cookie)).outcome).toMatchObject({ ok: false, status: 403, error: { code: "CONSENT_REQUIRED" } });
    });

    it("lets a student through who has turned 18 since, and marks them active", async () => {
      const cookie = await minorSignedIn();
      const before = now;
      try {
        now = new Date("2028-03-04T09:00:00Z");
        expect((await call(paidThing, {}, cookie)).outcome).toEqual({ ok: true, data: { checkedOut: true } });
        expect(await UserModel.findOne({ email: minor.email }).lean()).toMatchObject({ status: "active" });
      } finally {
        now = before;
      }
    });
  });

  describe("#41 turning 18 while waiting", () => {
    async function statusAt(cookie: string, at: string) {
      const before = now;
      try {
        now = new Date(at);
        const { outcome } = await call(whoAmI, {}, cookie);
        return outcome;
      } finally {
        now = before;
      }
    }
    const adultAudits = async () => {
      const user = await UserModel.findOne({ email: minor.email }).select({ _id: 1 }).lean();
      return AuditEntryModel.find({ action: "guardian.consent_not_needed", targetId: String(user?._id) }).lean();
    };

    it("activates on the next page load after the 18th birthday, and records it once", async () => {
      const cookie = await minorSignedIn();
      expect(await statusAt(cookie, "2028-03-04T09:00:00Z")).toEqual({ ok: true, data: { status: "active" } });
      expect(await UserModel.findOne({ email: minor.email }).lean()).toMatchObject({ status: "active" });
      expect(await statusAt(cookie, "2028-03-04T10:00:00Z")).toEqual({ ok: true, data: { status: "active" } });
      const audits = await adultAudits();
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ actor: { type: "system" }, targetType: "user", after: { status: "active" } });
    });

    it("activates on the birthday itself", async () => {
      const cookie = await minorSignedIn();
      expect(await statusAt(cookie, "2028-03-03T00:30:00Z")).toEqual({ ok: true, data: { status: "active" } });
    });

    it("activates from midnight Pakistan time on the birthday (19:30 UTC the day before)", async () => {
      const cookie = await minorSignedIn();
      expect(await statusAt(cookie, "2028-03-02T19:30:00Z")).toEqual({ ok: true, data: { status: "active" } });
    });

    it("keeps a student who is still 17 waiting, with nothing recorded", async () => {
      const cookie = await minorSignedIn();
      expect(await statusAt(cookie, "2028-03-02T18:30:00Z")).toEqual({ ok: true, data: { status: "pending_guardian_consent" } });
      expect(await UserModel.findOne({ email: minor.email }).lean()).toMatchObject({ status: "pending_guardian_consent" });
      expect(await adultAudits()).toHaveLength(0);
    });

    it("records only one switch when two requests arrive at once", async () => {
      const cookie = await minorSignedIn();
      const before = now;
      try {
        now = new Date("2028-03-04T09:00:00Z");
        await Promise.all([call(whoAmI, {}, cookie), call(whoAmI, {}, cookie)]);
      } finally {
        now = before;
      }
      expect(await adultAudits()).toHaveLength(1);
    });
  });

  describe("invite", () => {
    it("emails the guardian a consent link", async () => {
      const cookie = await minorSignedIn();
      const { outcome } = await call(inviteGuardianDefinition, { guardianEmail: " Sara@Example.com " }, cookie);
      expect(outcome).toEqual({ ok: true, data: { status: "invited", guardianEmail: "sara@example.com" } });
      const message = outbox.find((m) => m.to === "sara@example.com");
      expect(message?.text).toContain("Ali");
      expect(message?.text).toContain("http://localhost:3000/guardian-consent?token=");
    });

    it("refuses the student's own email", async () => {
      const cookie = await minorSignedIn();
      const { outcome } = await call(inviteGuardianDefinition, { guardianEmail: minor.email }, cookie);
      expect(outcome).toMatchObject({ ok: false, status: 400, error: { details: [{ field: "guardianEmail", code: "own_email" }] } });
    });

    it("allows 3 invites an hour", async () => {
      const cookie = await minorSignedIn();
      for (let i = 0; i < 3; i += 1) expect((await call(inviteGuardianDefinition, { guardianEmail: `p${i}@example.com` }, cookie)).outcome.ok).toBe(true);
      expect((await call(inviteGuardianDefinition, { guardianEmail: "p4@example.com" }, cookie)).outcome).toMatchObject({ ok: false, status: 429 });
    });

    it("only the newest link works", async () => {
      const cookie = await minorSignedIn();
      const first = await invite(cookie, "sara@example.com");
      await invite(cookie, "sara@example.com");
      expect((await call(guardianInviteInfoDefinition, { token: first })).outcome).toMatchObject({ ok: false, status: 404 });
    });

    it("refuses an adult (no consent needed)", async () => {
      await register({ ...minor, dateOfBirth: "1999-01-01" });
      const cookie = await signIn(minor.email, minor.password);
      expect((await call(inviteGuardianDefinition, { guardianEmail: "sara@example.com" }, cookie)).outcome).toMatchObject({ ok: false, status: 403 });
    });
  });

  describe("consent", () => {
    it("shows the guardian who is asking, without exposing more", async () => {
      const token = await invite(await minorSignedIn());
      expect((await call(guardianInviteInfoDefinition, { token })).outcome).toEqual({
        ok: true,
        data: { studentFirstName: "Ali", guardianEmail: "sara@example.com", accountExists: false },
      });
    });

    it("creates a confirmed Parent account, records consent, activates the student and signs the parent in", async () => {
      const token = await invite(await minorSignedIn());
      const { outcome, jar } = await call(approveGuardianConsentDefinition, { token, newAccount: parentDetails });
      expect(outcome).toEqual({ ok: true, data: { status: "approved" } });

      const parent = await UserModel.findOne({ email: "sara@example.com" }).lean();
      expect(parent).toMatchObject({ role: "parent", status: "active", emailVerified: true });
      const student = await UserModel.findOne({ email: minor.email }).lean();
      expect(student?.status).toBe("active");
      const link = await UserModel.db.collection("guardianLinks").findOne({ studentId: student?._id });
      expect(link).toMatchObject({ guardianId: parent?._id, status: "accepted", policyVersion: GUARDIAN_POLICY_VERSION, ip: "203.0.113.30", consentAt: now });
      expect(cookieOf(jar)).toContain("aa.session_token=");
      expect(outbox.some((m) => m.to === minor.email && /approved/i.test(m.subject))).toBe(true);
      expect(await UserModel.db.collection("auditLog").countDocuments({ action: "guardian.consent_given", targetId: student?._id })).toBe(1);

      // The link is single-use, and the student can now use paid features.
      expect((await call(approveGuardianConsentDefinition, { token, newAccount: parentDetails })).outcome).toMatchObject({ ok: false, status: 404 });
      expect((await call(paidThing, {}, await signIn(minor.email, minor.password))).outcome.ok).toBe(true);
    });

    it("lets an existing Parent approve while signed in", async () => {
      await register({ ...minor, name: "Sara Khan", email: "sara@example.com", dateOfBirth: "1980-01-01" });
      await UserModel.updateOne({ email: "sara@example.com" }, { $set: { role: "parent" } });
      const parentCookie = await signIn("sara@example.com", minor.password);
      const token = await invite(await minorSignedIn());
      expect((await call(guardianInviteInfoDefinition, { token })).outcome).toMatchObject({ ok: true, data: { accountExists: true } });
      expect((await call(approveGuardianConsentDefinition, { token }, parentCookie)).outcome).toEqual({ ok: true, data: { status: "approved" } });
    });

    it("asks an existing account to sign in first instead of creating another", async () => {
      await register({ ...minor, name: "Sara Khan", email: "sara@example.com", dateOfBirth: "1980-01-01" });
      const token = await invite(await minorSignedIn());
      const { outcome } = await call(approveGuardianConsentDefinition, { token, newAccount: parentDetails });
      expect(outcome).toMatchObject({ ok: false, status: 403, error: { details: [{ code: "sign_in_first" }] } });
    });

    it("refuses someone signed in as a different account, or as a non-parent", async () => {
      const token = await invite(await minorSignedIn(), "sara@example.com");
      await register({ ...minor, name: "Other Person", email: "other@example.com", dateOfBirth: "1980-01-01" });
      const other = await signIn("other@example.com", minor.password);
      expect((await call(approveGuardianConsentDefinition, { token }, other)).outcome).toMatchObject({ ok: false, status: 403 });
    });

    it("refuses an under-18 guardian", async () => {
      const token = await invite(await minorSignedIn());
      const { outcome } = await call(approveGuardianConsentDefinition, { token, newAccount: { ...parentDetails, dateOfBirth: "2009-01-01" } });
      expect(outcome).toMatchObject({ ok: false, status: 400, error: { details: [{ field: "newAccount.dateOfBirth", code: "guardian_too_young" }] } });
    });

    it("refuses an expired link (7 days)", async () => {
      const token = await invite(await minorSignedIn());
      now = new Date(now.getTime() + 7 * DAY_MS + HOUR_MS);
      expect((await call(approveGuardianConsentDefinition, { token, newAccount: parentDetails })).outcome).toMatchObject({ ok: false, status: 404 });
    });

    it("review fix: two approvals at once give one consent record naming a real account", async () => {
      const token = await invite(await minorSignedIn());
      const results = await Promise.all([
        call(approveGuardianConsentDefinition, { token, newAccount: parentDetails }),
        call(approveGuardianConsentDefinition, { token, newAccount: parentDetails }),
      ]);
      expect(results.filter((r) => r.outcome.ok)).toHaveLength(1);
      expect(await UserModel.countDocuments({ email: "sara@example.com" })).toBe(1);
      const parent = await UserModel.findOne({ email: "sara@example.com" }).lean();
      const links = await UserModel.db.collection("guardianLinks").find({}).toArray();
      expect(links).toHaveLength(1);
      expect(links[0]?.guardianId).toBe(parent?._id);
    });

    it("review fix: approve racing decline never leaves a Parent account without consent", async () => {
      const token = await invite(await minorSignedIn());
      const [approved, declined] = await Promise.all([
        call(approveGuardianConsentDefinition, { token, newAccount: parentDetails }),
        call(declineGuardianConsentDefinition, { token }),
      ]);
      expect([approved.outcome.ok, declined.outcome.ok].filter(Boolean)).toHaveLength(1);
      if (declined.outcome.ok) {
        expect(await UserModel.countDocuments({ email: "sara@example.com" })).toBe(0);
        expect(cookieOf(approved.jar)).toBe("");
      } else {
        expect(await UserModel.db.collection("guardianLinks").countDocuments()).toBe(1);
      }
    });

    it("review fix: a failed account creation gives the link back", async () => {
      const token = await invite(await minorSignedIn());
      const bad = await call(approveGuardianConsentDefinition, { token, newAccount: { ...parentDetails, dateOfBirth: "2009-01-01" } });
      expect(bad.outcome.ok).toBe(false);
      expect((await call(approveGuardianConsentDefinition, { token, newAccount: parentDetails })).outcome).toEqual({ ok: true, data: { status: "approved" } });
    });

    it("records a decline: no consent, student told, link used", async () => {
      const token = await invite(await minorSignedIn());
      expect((await call(declineGuardianConsentDefinition, { token })).outcome).toEqual({ ok: true, data: { status: "declined" } });
      expect(await UserModel.db.collection("guardianLinks").countDocuments()).toBe(0);
      expect(await UserModel.findOne({ email: minor.email }).lean()).toMatchObject({ status: "pending_guardian_consent" });
      expect(outbox.some((m) => m.to === minor.email && /declined/i.test(m.subject))).toBe(true);
      expect((await call(guardianInviteInfoDefinition, { token })).outcome).toMatchObject({ ok: false, status: 404 });
    });
  });
});
