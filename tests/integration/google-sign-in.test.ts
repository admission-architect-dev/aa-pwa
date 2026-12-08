import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { signInDefinition, signUpDefinition, verifyEmailDefinition } from "@/features/auth/server/auth-flows";
import { finishAccountDefinition, googleCallbackDefinition, linkGoogleDefinition, startGoogleSignInDefinition } from "@/features/auth/server/google-flows";
import { CURRENT_TERMS_VERSION } from "@/config/legal";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { homePathFor } from "@/lib/auth/session-policy";
import { UserModel } from "@/lib/auth/user.model";
import type { EmailMessage } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import { createFakeGoogle } from "../helpers/fake-google";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const google = createFakeGoogle(CLIENT_ID);

let now = new Date("2026-11-20T09:00:00Z");
const outbox: EmailMessage[] = [];
let deps: ServerDeps;

vi.stubGlobal(
  "fetch",
  vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.pwnedpasswords.com/range/")) return new Response("");
    if (url.startsWith("https://www.googleapis.com/") || url.startsWith("https://oauth2.googleapis.com/")) return google.fetch(input, init);
    throw new Error(`unexpected fetch ${url}`);
  }),
);

type CallOptions = { ip?: string; cookie?: string };

async function call<TSchema extends z.ZodType, TResult>(definition: GuardDefinition<TSchema, TResult>, input: unknown, options: CallOptions = {}) {
  const tasks: (() => Promise<void>)[] = [];
  const jar = createMemoryCookieJar();
  const userAgent = "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36";
  const headers = new Headers({ "user-agent": userAgent, ...(options.cookie ? { cookie: options.cookie } : {}) });
  const outcome = await runGuarded(
    definition,
    input,
    {
      headers,
      meta: { requestId: `req-${Math.random().toString(36).slice(2, 10)}`, ip: options.ip ?? "203.0.113.9", userAgent, country: null },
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

const person = { name: "Bilal Ahmed", email: "bilal@example.com", password: "a long enough passphrase", dateOfBirth: "1999-05-05", countryCode: "PK", acceptTerms: true };

function lastToken(to: string, path: string): string {
  const message = outbox.filter((m) => m.to === to && m.text.includes(path)).at(-1);
  const match = message?.text.match(/token=([A-Za-z0-9_%-]+)/);
  if (!match?.[1]) throw new Error(`no ${path} link sent to ${to}`);
  return decodeURIComponent(match[1]);
}

async function register(overrides: Partial<typeof person> = {}, { verify = true } = {}) {
  const who = { ...person, ...overrides };
  await call(signUpDefinition, who);
  if (verify) await call(verifyEmailDefinition, { token: lastToken(who.email, "/verify-email") });
  return who;
}

async function signIn(email = person.email, password = person.password) {
  const { outcome, jar } = await call(signInDefinition, { email, password });
  if (!outcome.ok) throw new Error(`sign-in failed: ${outcome.error.message}`);
  return cookieOf(jar);
}

const probe = (access: GuardDefinition<z.ZodObject, unknown>["access"]) =>
  ({ name: "test.probe", access, input: z.object({}), handler: async (_input, ctx) => ({ status: ctx.user?.status ?? null }) }) satisfies GuardDefinition<
    z.ZodObject,
    { status: string | null }
  >;

describe("AUTH-04 Sign in with Google", () => {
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
        googleClientId: CLIENT_ID,
        googleClientSecret: "test-secret",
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
    google.reset();
    now = new Date(now.getTime() + DAY_MS);
    for (const name of ["users", "accounts", "sessions", "verifications", "emailVerificationTokens", "rateLimits", "revokedSessions", "loginHolds"]) {
      await UserModel.db.collection(name).deleteMany({});
    }
  });

  describe("profile-incomplete access rule", () => {
    async function signedInWithStatus(status: "pending_profile" | "active") {
      await register();
      const cookie = await signIn();
      await UserModel.updateOne({ email: person.email }, { $set: { status } });
      return cookie;
    }

    it("treats a pending_profile account as signed out everywhere else (401)", async () => {
      const cookie = await signedInWithStatus("pending_profile");
      const { outcome } = await call(probe({ kind: "authenticated" }), {}, { cookie });
      expect(outcome).toMatchObject({ ok: false, status: 401 });
    });

    it("lets a pending_profile account through the profile-incomplete rule", async () => {
      const cookie = await signedInWithStatus("pending_profile");
      const { outcome } = await call(probe({ kind: "profile-incomplete" }), {}, { cookie });
      expect(outcome).toEqual({ ok: true, data: { status: "pending_profile" } });
    });

    it("refuses an active account on the profile-incomplete rule (403)", async () => {
      const cookie = await signedInWithStatus("active");
      const { outcome } = await call(probe({ kind: "profile-incomplete" }), {}, { cookie });
      expect(outcome).toMatchObject({ ok: false, status: 403 });
    });

    it("refuses a signed-out caller on the profile-incomplete rule (401)", async () => {
      const { outcome } = await call(probe({ kind: "profile-incomplete" }), {});
      expect(outcome).toMatchObject({ ok: false, status: 401 });
    });
  });

  describe("signing in", () => {
    const sessionCount = () => UserModel.db.collection("sessions").countDocuments();
    const googleAccounts = () => UserModel.db.collection("accounts").countDocuments({ providerId: "google" });

    it("creates a new Gmail user as pending_profile, verified, student, and signs them in", async () => {
      const { response, location } = await googleRoundTrip(google.idToken({ email: "ada@gmail.com", name: "Ada Lovelace" }));
      expect(response.status).toBe(302);
      expect(location.pathname).toBe("/finish-account");
      const user = await UserModel.findOne({ email: "ada@gmail.com" }).lean();
      expect(user).toMatchObject({ status: "pending_profile", emailVerified: true, role: "student", name: "Ada Lovelace" });
      expect(await googleAccounts()).toBe(1);
      expect(response.headers.getSetCookie().some((c) => c.startsWith("aa.session_token="))).toBe(true);
      expect(await audits(user?._id, "user.registered")).toEqual([expect.objectContaining({ after: { method: "google", status: "pending_profile" } })]);
      expect(await audits(user?._id, "auth.login")).toHaveLength(1);
    });

    it("Forge a token with wrong audience: rejected", async () => {
      const { location, response } = await googleRoundTrip(google.idToken({ aud: "someone-else.apps.googleusercontent.com" }));
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("error")).toBeTruthy();
      expect(await UserModel.countDocuments()).toBe(0);
      expect(await sessionCount()).toBe(0);
      expect(response.headers.getSetCookie().some((c) => c.startsWith("aa.session_token=") && !c.startsWith("aa.session_token=;"))).toBe(false);
    });

    it("Sign in with Google using an existing email: linking prompt returned, not silent login", async () => {
      await register({ email: "ada@gmail.com" });
      const { location } = await googleRoundTrip(google.idToken({ email: "ada@gmail.com" }));
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("error")).toBe("account_not_linked");
      expect(await sessionCount()).toBe(0);
      expect(await googleAccounts()).toBe(0);
    });

    it("doesn't link to an unverified (pre-registered) account with the same email either", async () => {
      await register({ email: "ada@gmail.com" }, { verify: false });
      const { location } = await googleRoundTrip(google.idToken({ email: "ada@gmail.com" }));
      expect(location.searchParams.get("error")).toBe("account_not_linked");
      expect(await sessionCount()).toBe(0);
      expect(await googleAccounts()).toBe(0);
    });

    it("R31: never stores Google's access, refresh or ID token, on sign-up or on a later sign-in", async () => {
      await googleRoundTrip(google.idToken());
      await googleRoundTrip(google.idToken());
      const account = await UserModel.db.collection("accounts").findOne({ providerId: "google" });
      expect(account).toBeTruthy();
      expect(account?.accessToken ?? null).toBeNull();
      expect(account?.refreshToken ?? null).toBeNull();
      expect(account?.idToken ?? null).toBeNull();
      expect(JSON.stringify(account)).not.toContain("fake-access-token");
    });

    it("signs a returning Google user in and sends them on to /continue", async () => {
      await googleRoundTrip(google.idToken());
      const { location, response } = await googleRoundTrip(google.idToken());
      expect(location.pathname).toBe("/continue");
      expect(response.headers.getSetCookie().some((c) => c.startsWith("aa.session_token="))).toBe(true);
      expect(await sessionCount()).toBe(2);
    });

    it.each([
      ["a suspended account", { status: "suspended" }],
      ["an Admin (needs two-factor, not available yet)", { status: "active", role: "admin" }],
    ])("refuses %s, with no session", async (_label, change) => {
      await googleRoundTrip(google.idToken());
      await UserModel.db.collection("sessions").deleteMany({});
      await UserModel.updateOne({ email: "ada@gmail.com" }, { $set: change });
      const { location } = await googleRoundTrip(google.idToken());
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("error")).toBeTruthy();
      expect(await sessionCount()).toBe(0);
    });

    describe("while student sign-up is closed (waitlist-only launch, 2026-11-24)", () => {
      it("sends a new Google email back to /login with signup_disabled and creates nothing", async () => {
        const open = deps;
        deps = { ...open, env: { ...open.env, studentSignUp: "closed" } };
        try {
          const { location, response } = await googleRoundTrip(google.idToken({ email: "new@gmail.com" }));
          expect(location.pathname).toBe("/login");
          expect(location.searchParams.get("error")).toBe("signup_disabled");
          expect(await UserModel.countDocuments()).toBe(0);
          expect(await sessionCount()).toBe(0);
          expect(response.headers.getSetCookie().some((c) => c.startsWith("aa.session_token=") && !c.startsWith("aa.session_token=;"))).toBe(false);
        } finally {
          deps = open;
        }
      });

      it("still refuses through the account-creation backstop if the provider setting were missed", async () => {
        // Same auth instance (built while open), so only the database hook sees "closed".
        const env = deps.env;
        env.studentSignUp = "closed";
        try {
          const { location } = await googleRoundTrip(google.idToken({ email: "new@gmail.com" }));
          expect(location.pathname).toBe("/login");
          expect(location.searchParams.get("error")).toBeTruthy();
          expect(await UserModel.countDocuments()).toBe(0);
          expect(await sessionCount()).toBe(0);
        } finally {
          env.studentSignUp = null;
        }
      });

      it("still signs in someone who already has a Google account", async () => {
        await googleRoundTrip(google.idToken());
        const open = deps;
        deps = { ...open, env: { ...open.env, studentSignUp: "closed" } };
        try {
          const { location } = await googleRoundTrip(google.idToken());
          expect(location.pathname).toBe("/continue");
          expect(await sessionCount()).toBe(2);
        } finally {
          deps = open;
        }
      });
    });

    it("sends someone who pressed Cancel at Google back to /login with access_denied", async () => {
      const { location, response } = await googleRoundTrip(null, { extra: { error: "access_denied" } });
      expect(response.status).toBe(302);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("error")).toBe("access_denied");
    });

    it("accepts the extra parameters Google adds to the callback", async () => {
      const extra = { scope: "email profile openid https://www.googleapis.com/auth/userinfo.email", authuser: "0", prompt: "consent", hd: "example.com", iss: "https://accounts.google.com" };
      const { location } = await googleRoundTrip(google.idToken(), { extra });
      expect(location.pathname).toBe("/finish-account");
    });

    it("refuses a callback without this browser's state cookie", async () => {
      const { location } = await googleRoundTrip(google.idToken(), { dropStateCookie: true });
      expect(location.pathname).toBe("/login");
      expect(await sessionCount()).toBe(0);
    });

    it("refuses a replayed callback (same state twice)", async () => {
      const first = await googleRoundTrip(google.idToken());
      expect(first.location.pathname).toBe("/finish-account");
      google.queueIdToken(google.idToken());
      const { outcome } = await call(googleCallbackDefinition, { code: "fake-code", state: first.state }, { cookie: first.stateCookie });
      if (!outcome.ok) throw new Error(outcome.error.message);
      const replay = new URL(outcome.data.headers.get("location") ?? "", "http://localhost:3000");
      expect(replay.pathname).toBe("/login");
      expect(await sessionCount()).toBe(1);
    });

    it("starts Google from Settings → Security only after the password is checked, then links", async () => {
      await register({ email: "ada@gmail.com" });
      const cookie = await signIn("ada@gmail.com");
      const { location } = await googleRoundTrip(google.idToken({ email: "ada@gmail.com" }), { cookie, link: { currentPassword: person.password } });
      expect(location.pathname).toBe("/settings");
      expect(location.searchParams.get("linked")).toBe("google");
      const user = await UserModel.findOne({ email: "ada@gmail.com" }).lean();
      expect(await UserModel.db.collection("accounts").countDocuments({ providerId: "google", userId: user?._id })).toBe(1);
      expect(await audits(user?._id, "auth.google_linked")).toHaveLength(1);

      // From now on Google signs this person in directly.
      await UserModel.db.collection("sessions").deleteMany({});
      const again = await googleRoundTrip(google.idToken({ email: "ada@gmail.com" }));
      expect(again.location.pathname).toBe("/continue");
      expect(await sessionCount()).toBe(1);
    });

    it("refuses to link with a wrong password", async () => {
      await register({ email: "ada@gmail.com" });
      const cookie = await signIn("ada@gmail.com");
      const { outcome } = await call(linkGoogleDefinition, { currentPassword: "not my password at all" }, { cookie });
      expect(outcome).toMatchObject({ ok: false, status: 400, error: { details: [{ field: "currentPassword", code: "invalid_password" }] } });
    });

    it("refuses to link a Google account with a different email", async () => {
      await register();
      const cookie = await signIn();
      const { location } = await googleRoundTrip(google.idToken({ email: "someone.else@gmail.com" }), { cookie, link: { currentPassword: person.password } });
      expect(location.pathname).toBe("/settings");
      expect(location.searchParams.get("error")).toBeTruthy();
      expect(await googleAccounts()).toBe(0);
    });

    it("refuses to link a Google account that already belongs to someone else", async () => {
      await googleRoundTrip(google.idToken({ sub: "shared-google-id", email: "ada@gmail.com" }));
      await register();
      const cookie = await signIn();
      const { location } = await googleRoundTrip(google.idToken({ sub: "shared-google-id", email: person.email }), { cookie, link: { currentPassword: person.password } });
      expect(location.searchParams.get("error")).toBeTruthy();
      const bilal = await UserModel.findOne({ email: person.email }).lean();
      expect(await UserModel.db.collection("accounts").countDocuments({ providerId: "google", userId: bilal?._id })).toBe(0);
    });

    it("refuses linking for an account without a password (Google-only)", async () => {
      const { response } = await googleRoundTrip(google.idToken());
      await UserModel.updateOne({ email: "ada@gmail.com" }, { $set: { status: "active" } });
      const cookie = sessionCookieFrom(response);
      const { outcome } = await call(linkGoogleDefinition, { currentPassword: "anything at all" }, { cookie });
      expect(outcome).toMatchObject({ ok: false, status: 403 });
    });

    describe("finish your account (SRD 3.3 step 1)", () => {
      const details = { name: "Ada Lovelace", dateOfBirth: "1999-05-05", countryCode: "GB", acceptTerms: true };

      async function newGoogleUser(claims = {}) {
        const { response } = await googleRoundTrip(google.idToken(claims));
        return sessionCookieFrom(response);
      }

      it("activates an adult and stores the details and the Terms version", async () => {
        const cookie = await newGoogleUser();
        const { outcome } = await call(finishAccountDefinition, details, { cookie });
        expect(outcome).toEqual({ ok: true, data: { home: homePathFor("student") } });
        const user = await UserModel.findOne({ email: "ada@gmail.com" }).lean();
        expect(user).toMatchObject({ status: "active", dateOfBirth: "1999-05-05", countryCode: "GB", termsVersion: CURRENT_TERMS_VERSION, termsAcceptedAt: now });
        expect(await audits(user?._id, "user.profile_completed")).toHaveLength(1);
      });

      it("sends an under-18 to guardian consent (SRD 3.3 step 4)", async () => {
        const cookie = await newGoogleUser();
        await call(finishAccountDefinition, { ...details, dateOfBirth: "2010-01-01" }, { cookie });
        expect(await UserModel.findOne({ email: "ada@gmail.com" }).lean()).toMatchObject({ status: "pending_guardian_consent" });
      });

      it("refuses an age outside 13–100 (AUTH-01)", async () => {
        const cookie = await newGoogleUser();
        const { outcome } = await call(finishAccountDefinition, { ...details, dateOfBirth: "2015-01-01" }, { cookie });
        expect(outcome).toMatchObject({ ok: false, status: 400, error: { details: [{ field: "dateOfBirth", code: "age_out_of_range" }] } });
        expect(await UserModel.findOne({ email: "ada@gmail.com" }).lean()).toMatchObject({ status: "pending_profile" });
      });

      it("keeps a Google name that breaks AUTH-01 rules until the person fixes it", async () => {
        const cookie = await newGoogleUser({ name: "🦄" });
        expect(await UserModel.findOne({ email: "ada@gmail.com" }).lean()).toMatchObject({ name: "🦄", status: "pending_profile" });
        const bad = await call(finishAccountDefinition, { ...details, name: "🦄" }, { cookie });
        expect(bad.outcome).toMatchObject({ ok: false, status: 400, error: { details: expect.arrayContaining([expect.objectContaining({ field: "name" })]) } });
        const good = await call(finishAccountDefinition, details, { cookie });
        expect(good.outcome.ok).toBe(true);
        expect(await UserModel.findOne({ email: "ada@gmail.com" }).lean()).toMatchObject({ name: "Ada Lovelace" });
      });

      it("needs the Terms accepted", async () => {
        const cookie = await newGoogleUser();
        const { outcome } = await call(finishAccountDefinition, { ...details, acceptTerms: false }, { cookie });
        expect(outcome).toMatchObject({ ok: false, status: 400 });
      });

      it("refuses an account that is already set up (403)", async () => {
        await register();
        const cookie = await signIn();
        const { outcome } = await call(finishAccountDefinition, details, { cookie });
        expect(outcome).toMatchObject({ ok: false, status: 403 });
      });
    });

    it("can't start when Google isn't configured", async () => {
      const off = { ...deps, env: { ...deps.env, googleClientId: null, googleClientSecret: null } };
      const outcome = await runGuarded(
        startGoogleSignInDefinition,
        {},
        { headers: new Headers(), meta: { requestId: "req-off", ip: "203.0.113.9", userAgent: "vitest", country: null }, prepare: () => prepareDatabase(off), cookies: createMemoryCookieJar(), defer: () => undefined },
        off,
      );
      expect(outcome).toMatchObject({ ok: false, status: 404 });
    });
  });
});

/** Audit entries for one user and action (AUD-01). */
function audits(userId: string | undefined, action: string) {
  return UserModel.db.collection("auditLog").find({ targetId: userId, action }).toArray();
}

/** The session cookie a callback response set, as a request Cookie header. */
function sessionCookieFrom(response: Response): string {
  const set = response.headers.getSetCookie().find((c) => c.startsWith("aa.session_token="));
  if (!set) throw new Error("no session cookie");
  return set.split(";")[0] ?? "";
}

/**
 * Start → (Google) → callback, the way a browser does it: the state from
 * Google's URL, the state cookie from the start response, and a code Google's
 * fake token endpoint exchanges for `idToken`.
 */
async function googleRoundTrip(
  idToken: string | null,
  options: { cookie?: string; extra?: Record<string, string>; dropStateCookie?: boolean; link?: { currentPassword: string } } = {},
) {
  const start = options.link
    ? await call(linkGoogleDefinition, options.link, { cookie: options.cookie })
    : await call(startGoogleSignInDefinition, {}, { cookie: options.cookie });
  if (!start.outcome.ok) throw new Error(`start failed: ${start.outcome.error.message}`);
  const googleUrl = new URL(start.outcome.data.url);
  expect(googleUrl.origin).toBe("https://accounts.google.com");
  expect(googleUrl.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback/google");
  const state = googleUrl.searchParams.get("state") ?? "";
  const stateCookie = [options.cookie, options.dropStateCookie ? null : cookieOf(start.jar)].filter(Boolean).join("; ");
  if (idToken) google.queueIdToken(idToken);
  const query = { state, ...(idToken ? { code: "fake-code" } : {}), ...options.extra };
  const { outcome } = await call(googleCallbackDefinition, query, { cookie: stateCookie });
  if (!outcome.ok) throw new Error(`callback failed: ${outcome.status} ${outcome.error.message}`);
  const response = outcome.data;
  return { response, location: new URL(response.headers.get("location") ?? "", "http://localhost:3000"), state, stateCookie };
}
