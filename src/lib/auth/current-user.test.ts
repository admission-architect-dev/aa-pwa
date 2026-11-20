// Regression (2026-11-20): signing out emailed people about "unusual activity".
// A Server Action that changes cookies makes Next re-render the page in the same
// request; headers() still carries the old Cookie header there, so the layout's
// session check saw the just-ended session "reused". cookies() reflects the change.
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionUser = vi.fn<(headers: Headers) => Promise<null>>(async () => null);
let requestCookieHeader = "";
let currentCookies = "";

vi.mock("server-only", () => ({}));
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: requestCookieHeader, "user-agent": "vitest" }),
  cookies: async () => ({ toString: () => currentCookies }),
}));
vi.mock("./session", () => ({ getSessionUser: (headers: Headers) => getSessionUser(headers) }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({ env: { onVercel: false } }) }));
vi.mock("@/lib/access/prepare-database", () => ({ prepareDatabase: async () => undefined }));
vi.mock("@/lib/access/defer", () => ({ deferAfterResponse: () => undefined }));

const { getCurrentUser, getCurrentUserOrProfile } = await import("./current-user");

describe("getCurrentUser reads cookies as this request has changed them", () => {
  beforeEach(() => getSessionUser.mockClear());

  it.each([
    ["getCurrentUser", getCurrentUser],
    ["getCurrentUserOrProfile", getCurrentUserOrProfile],
  ])("%s: after sign-out in this request, the old session cookie isn't looked up", async (_name, read) => {
    requestCookieHeader = "aa.session_token=old-session.sig";
    currentCookies = ""; // the sign-out action deleted it
    await read();
    expect(getSessionUser.mock.calls[0]?.[0].get("cookie") ?? "").not.toContain("old-session");
  });

  it("still passes a live session cookie and keeps the other request headers", async () => {
    requestCookieHeader = "aa.session_token=live.sig";
    currentCookies = "aa.session_token=live.sig";
    await getCurrentUser();
    const passed = getSessionUser.mock.calls[0]?.[0];
    expect(passed?.get("cookie")).toBe("aa.session_token=live.sig");
    expect(passed?.get("user-agent")).toBe("vitest");
  });
});
