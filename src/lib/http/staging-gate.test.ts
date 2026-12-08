import { describe, expect, it } from "vitest";

import { basicPassword, stagingGate, stagingPathIsOpen } from "./staging-gate";

const PASSWORD = "correct horse staging";
const basic = (user: string, password: string) => `Basic ${btoa(`${user}:${password}`)}`;
const request = (pathname: string, authorization?: string) => ({ pathname, headers: new Headers(authorization ? { authorization } : {}) });

describe("staging password (decision #9)", () => {
  it("does nothing when no password is set (production, development)", async () => {
    expect(await stagingGate(request("/"), undefined)).toBeNull();
    expect(await stagingGate(request("/"), "")).toBeNull();
  });

  it("asks for the password with a browser sign-in box, kept out of caches and search", async () => {
    const response = await stagingGate(request("/dashboard"), PASSWORD);
    expect(response?.status).toBe(401);
    expect(response?.headers.get("WWW-Authenticate")).toMatch(/^Basic realm=/);
    expect(response?.headers.get("Cache-Control")).toBe("no-store");
    expect(response?.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("lets the right password in with any user name, and refuses a wrong or malformed one", async () => {
    expect(await stagingGate(request("/", basic("tester", PASSWORD)), PASSWORD)).toBeNull();
    expect(await stagingGate(request("/", basic("", PASSWORD)), PASSWORD)).toBeNull();
    expect((await stagingGate(request("/", basic("tester", "wrong")), PASSWORD))?.status).toBe(401);
    expect((await stagingGate(request("/", "Basic !!!not-base64"), PASSWORD))?.status).toBe(401);
    expect((await stagingGate(request("/", `Bearer ${PASSWORD}`), PASSWORD))?.status).toBe(401);
  });

  it("keeps the password colon-safe (only the first colon splits user from password)", () => {
    expect(basicPassword(basic("a", "pass:with:colons"))).toBe("pass:with:colons");
    expect(basicPassword(null)).toBeNull();
  });

  it("lets machine callers through: scheduled jobs, payment webhooks and the health check only", async () => {
    for (const path of ["/api/v1/jobs/bookings", "/api/v1/payments/webhooks/sandbox", "/api/v1/health"]) {
      expect(stagingPathIsOpen(path), path).toBe(true);
      expect(await stagingGate(request(path), PASSWORD), path).toBeNull();
    }
    for (const path of ["/api/v1/healthy", "/api/v1/jobsx", "/api/v1/documents", "/login", "/api/auth/callback/google"]) {
      expect(stagingPathIsOpen(path), path).toBe(false);
    }
  });
});
