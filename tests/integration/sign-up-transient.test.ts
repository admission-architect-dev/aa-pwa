// AUTH-01 regression (2026-11-20): MongoDB refuses writes to a collection while
// its indexes are being built ("Unable to write to collection ... due to catalog
// changes; please retry", a TransientTransactionError). Better Auth turns that
// into FAILED_TO_CREATE_USER without retrying, so our sign-up retries once.
import { APIError } from "better-auth/api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { signUpDefinition } from "@/features/auth/server/auth-flows";
import { runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getAuth } from "@/lib/auth/auth";
import { UserModel } from "@/lib/auth/user.model";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";

import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.stubGlobal("fetch", vi.fn(async () => new Response("")));

describe("AUTH-01: sign-up survives MongoDB's transient catalog-change error", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  beforeAll(async () => {
    db = await startTestDb();
    deps = {
      env: { appEnv: "test", appUrl: "http://localhost:3000", trustProxyHops: 0, onVercel: false, mongodbUri: db.uri, authSecret: null, groqApiKey: null, turnstileSecretKey: null, turnstileSiteKey: null, resendApiKey: null, emailFrom: null, jobSecret: null, googleClientId: null, googleClientSecret: null },
      clock: { now: () => new Date("2026-11-20T09:00:00Z") },
      email: { send: async () => undefined },
    };
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.stop();
  });

  const signUp = () =>
    runGuarded(
      signUpDefinition,
      { name: "Race Test", email: "race@example.com", password: "a long enough passphrase", dateOfBirth: "1990-01-01", countryCode: "PK", acceptTerms: true },
      { headers: new Headers(), meta: { requestId: "req-transient-1", ip: "192.0.2.1", userAgent: "vitest", country: null }, prepare: () => prepareDatabase(deps), cookies: createMemoryCookieJar(), defer: () => undefined },
      deps,
    );

  it("retries once and creates the account", async () => {
    await prepareDatabase(deps);
    const api = getAuth(deps).api;
    const real = api.signUpEmail.bind(api);
    const spy = vi
      .spyOn(api, "signUpEmail")
      .mockRejectedValueOnce(new APIError("UNPROCESSABLE_ENTITY", { code: "FAILED_TO_CREATE_USER", message: "Failed to create user" }))
      .mockImplementation(real);

    expect(await signUp()).toEqual({ ok: true, data: { status: "check_your_email" } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(await UserModel.countDocuments({ email: "race@example.com" })).toBe(1);
  });
});
