import { relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { findEntryPointFiles, unguardedExports } from "../helpers/rbac-registry";
import { startTestDb } from "../helpers/test-db";

// `connection()` marks a route as request-time inside Next.js; outside a request it throws.
vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

const SRC = fileURLToPath(new URL("../../src", import.meta.url));

describe("RBAC-01: every endpoint declares its access rule", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
    process.env.MONGODB_URI = db.uri;
  });
  afterAll(async () => {
    await db.stop();
  });

  it("every exported Server Action and Route Handler goes through the shared check", async () => {
    const files = findEntryPointFiles(SRC);
    expect(files.length).toBeGreaterThan(0);
    const problems: string[] = [];
    for (const file of files) {
      const moduleExports: Record<string, unknown> = await import(/* @vite-ignore */ file);
      for (const name of unguardedExports(moduleExports)) problems.push(`${relative(SRC, file)}#${name}`);
    }
    expect(problems).toEqual([]);
  });

  it("acceptance test: a route without a declaration is caught", () => {
    const sneakyRoute = { GET: async () => new Response("no access check") };
    expect(unguardedExports(sneakyRoute)).toEqual(["GET"]);
  });

  it("refuses JSON bodies over 1 MB and malformed JSON with the standard body (SRD 5.3)", async () => {
    const { defineRoute } = await import("@/lib/access/define-route");
    const { z } = await import("zod");
    const POST = defineRoute({
      name: "test.json",
      access: { kind: "public" },
      source: "json",
      input: z.object({ note: z.string().max(2_000_000) }),
      handler: async (input) => ({ length: input.note.length }),
    });
    const send = (body: string) => POST(new Request("http://localhost/api/v1/test", { method: "POST", body }));

    expect(await (await send(JSON.stringify({ note: "hi" }))).json()).toEqual({ length: 2 });
    const tooBig = await send(JSON.stringify({ note: "x".repeat(1024 * 1024 + 1) }));
    expect(tooBig.status).toBe(400);
    expect((await tooBig.json()).error.message).toBe("The request is too large.");
    const broken = await send("{not json");
    expect(broken.status).toBe(400);
    expect((await broken.json()).error).toMatchObject({ code: "VALIDATION_FAILED", requestId: expect.any(String) });
  });

  it("GET /api/v1/health reports the database with a request id and no caching", async () => {
    const { GET } = await import("@/app/api/v1/health/route");
    const response = await GET(new Request("http://localhost/api/v1/health", { headers: { "x-request-id": "monitor-1234abcd" } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "up" });
    expect(response.headers.get("x-request-id")).toBe("monitor-1234abcd");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
