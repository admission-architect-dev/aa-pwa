import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadEnv } from "@/config/env";

import { createFakeGoogle } from "../../../tests/helpers/fake-google";
import { GOOGLE_REDIRECT_PATH, googleProviderOptions } from "./google";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const env = loadEnv({ NODE_ENV: "test", GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "test-secret" });
const fake = createFakeGoogle(CLIENT_ID);

describe("AUTH-04: Google ID token verification", () => {
  beforeEach(() => vi.stubGlobal("fetch", fake.fetch));
  afterEach(() => vi.unstubAllGlobals());

  const userInfo = (idToken: string) => {
    const options = googleProviderOptions(env);
    if (!options?.getUserInfo) throw new Error("Google should be configured");
    return options.getUserInfo({ idToken, accessToken: "fake-access-token" });
  };

  it("accepts a token Google signed for our client", async () => {
    const result = await userInfo(fake.idToken({ email: " Ada@Gmail.com ", name: "Ada" }));
    expect(result?.user).toMatchObject({ email: "ada@gmail.com", emailVerified: true, name: "Ada" });
  });

  it("Forge a token with wrong audience: rejected", async () => {
    expect(await userInfo(fake.idToken({ aud: "someone-else.apps.googleusercontent.com" }))).toBeNull();
  });

  it("rejects a token signed with a key Google doesn't publish", async () => {
    expect(await userInfo(fake.idToken({}, { wrongKey: true }))).toBeNull();
  });

  it("rejects an expired token", async () => {
    const past = Math.floor(Date.now() / 1000) - 7200;
    expect(await userInfo(fake.idToken({ iat: past, exp: past + 3600 }))).toBeNull();
  });

  it("rejects a token from another issuer", async () => {
    expect(await userInfo(fake.idToken({ iss: "https://evil.example" }))).toBeNull();
  });

  it("rejects an email Google hasn't verified (SRD 3.3 step 3)", async () => {
    expect(await userInfo(fake.idToken({ email_verified: false }))).toBeNull();
  });
});

describe("AUTH-04: Google configuration", () => {
  it("is off when neither value is set", () => {
    expect(googleProviderOptions(loadEnv({ NODE_ENV: "test" }))).toBeNull();
  });

  it("refuses half a configuration, naming the variable but not the value", () => {
    expect(() => loadEnv({ NODE_ENV: "test", GOOGLE_CLIENT_ID: CLIENT_ID })).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() => loadEnv({ NODE_ENV: "test", GOOGLE_CLIENT_SECRET: "test-secret" })).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() => loadEnv({ NODE_ENV: "test", GOOGLE_CLIENT_SECRET: "test-secret" })).not.toThrow(/test-secret/);
  });

  it("blocks first-time Google sign-ups only while student sign-up is closed", () => {
    expect(googleProviderOptions(env)?.disableImplicitSignUp).toBe(false);
    const closed = loadEnv({ NODE_ENV: "test", GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "test-secret", STUDENT_SIGN_UP: "closed" });
    expect(googleProviderOptions(closed)?.disableImplicitSignUp).toBe(true);
  });

  it("pins the redirect URI to /api/auth/callback/google", () => {
    expect(GOOGLE_REDIRECT_PATH).toBe("/api/auth/callback/google");
    expect(googleProviderOptions(env)?.redirectURI).toBe("http://localhost:3000/api/auth/callback/google");
  });
});
