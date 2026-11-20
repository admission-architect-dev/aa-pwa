import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { signInDefinition, signUpDefinition, verifyEmailDefinition } from "@/features/auth/server/auth-flows";
import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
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
        onVercel: false,
        mongodbUri: db.uri,
        authSecret: null,
        groqApiKey: null,
        turnstileSecretKey: null,
        turnstileSiteKey: null,
        resendApiKey: null,
        emailFrom: null,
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
});
