// AUTH-04 review fix (2026-11-20): the Google callback is reached by a browser
// navigation, so a refused request must send the person back to a page with a
// message, never leave them on a raw JSON error body.
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { defineRoute } from "@/lib/access/define-route";
import { AppError } from "@/lib/errors/app-error";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.mock("@/lib/access/prepare-database", () => ({ prepareDatabase: () => Promise.resolve() }));
vi.mock("@/lib/server-deps", () => ({
  getServerDeps: () => ({
    env: { appEnv: "test", appUrl: "http://localhost:3000", trustProxyHops: 0, onVercel: false },
    clock: { now: () => new Date("2026-11-20T09:00:00Z") },
    email: { send: async () => undefined },
  }),
}));

function routeThat(handler: () => Promise<Response>) {
  return defineRoute({
    name: "test.redirecting-route",
    access: { kind: "public" },
    input: z.object({ code: z.string().optional() }),
    source: "query",
    respond: "response",
    failureRedirectPath: "/login",
    handler,
  });
}

const get = (route: (request: Request) => Promise<Response>, query: string) =>
  route(new Request(`http://localhost:3000/api/auth/callback/google?${query}`));

describe("defineRoute with respond: 'response' (AUTH-04 callback)", () => {
  it("passes the handler's redirect through", async () => {
    const response = await get(routeThat(async () => Response.redirect("http://localhost:3000/continue", 302)), "code=abc");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("http://localhost:3000/continue");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["an unknown parameter", "evil=1", async () => Response.redirect("http://localhost:3000/continue", 302), "invalid_callback_request"],
    ["a rate limit", "code=abc", async () => Promise.reject(new AppError("RATE_LIMITED", "Too many requests.")), "rate_limited"],
    ["an unexpected error", "code=abc", async () => Promise.reject(new Error("database blip")), "internal_server_error"],
  ])("sends %s back to /login with an error code, not JSON", async (_label, query, handler, code) => {
    const response = await get(routeThat(handler), query);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/login?error=${code}`);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("content-type") ?? "").not.toContain("json");
  });
});
