import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { createConsoleEmailSender } from "@/lib/email/send-email";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import { permissionsFor } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";
import { safeKeySchema } from "@/lib/validation/common";

import { startTestDb } from "../helpers/test-db";

// Until the auth library lands, a test header stands in for a signed-in session.
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: async (headers: Headers) => {
    const role = headers.get("x-test-role");
    if (role !== "student" && role !== "admin") return null;
    return { id: `user-${role}`, role, status: "active", permissions: permissionsFor(role), sessionId: `session-${role}` };
  },
}));

const deps: ServerDeps = {
  env: {
    appEnv: "test",
    appUrl: "http://localhost:3000",
    trustProxyHops: 0,
    onVercel: false,
    mongodbUri: null,
    authSecret: null,
    groqApiKey: null,
    turnstileSecretKey: null,
    turnstileSiteKey: null,
    resendApiKey: null,
    emailFrom: null, jobSecret: null, googleClientId: null, googleClientSecret: null,
  },
  clock: { now: () => new Date("2026-11-19T09:00:00Z") },
  email: createConsoleEmailSender(() => undefined),
};

let requestCounter = 0;
function call<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
  input: unknown,
  options: { role?: string; ip?: string; prepare?: () => Promise<void> } = {},
) {
  requestCounter += 1;
  const headers = new Headers(options.role ? { "x-test-role": options.role, "user-agent": "vitest" } : { "user-agent": "vitest" });
  return runGuarded(
    definition,
    input,
    {
      headers,
      meta: { requestId: `req-${requestCounter}`, ip: options.ip ?? `198.51.100.${requestCounter % 250}`, userAgent: "vitest" },
      prepare: options.prepare,
      cookies: createMemoryCookieJar(),
      defer: () => undefined,
    },
    deps,
  );
}

const echo = {
  name: "test.echo",
  access: { kind: "public" },
  input: z.object({ name: z.string().trim().min(2), tags: z.record(safeKeySchema, z.string()).optional() }),
  handler: async (input) => ({ hello: input.name }),
} satisfies GuardDefinition<z.ZodObject<{ name: z.ZodString; tags: z.ZodOptional<z.ZodRecord<typeof safeKeySchema, z.ZodString>> }>, unknown>;

const leadsOnly = {
  name: "test.leads-only",
  access: { kind: "permission", permission: "lead:read" },
  input: z.object({}),
  handler: async (_input, { user }) => ({ seenBy: user?.role }),
} satisfies GuardDefinition<z.ZodObject<Record<string, never>>, unknown>;

describe("shared access check (RBAC-01, SRD 2.3/2.4/5.3)", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
  });
  afterAll(async () => {
    await db.stop();
  });

  it("runs a valid public call and trims input", async () => {
    expect(await call(echo, { name: "  Ayesha " })).toEqual({ ok: true, data: { hello: "Ayesha" } });
  });

  it("rejects invalid input with field details (400)", async () => {
    const result = await call(echo, { name: "A" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(400);
    expect(result.error).toMatchObject({ code: "VALIDATION_FAILED", requestId: expect.any(String) });
    expect(result.error.details[0]?.field).toBe("name");
  });

  it("rejects unknown fields instead of ignoring them (SRD 5.3 whitelist mode)", async () => {
    const result = await call(echo, { name: "Ayesha", role: "super_admin" });
    expect(!result.ok && result.error.details).toEqual([{ field: "role", code: "unrecognized_key", message: "This field isn't accepted" }]);
  });

  it("rejects unknown fields inside nested objects and arrays too", async () => {
    const nested = {
      name: "test.nested",
      access: { kind: "public" },
      input: z.object({
        address: z.object({ city: z.string() }).optional(),
        people: z.array(z.object({ name: z.string() })).default([]),
        tags: z.record(safeKeySchema, z.string()).optional(),
      }),
      handler: async () => "ok",
    } satisfies GuardDefinition<z.ZodType, string>;
    const result = await call(nested, { address: { city: "Lahore", isAdmin: true }, people: [{ name: "A" }, { name: "B", role: "x" }] });
    expect(!result.ok && result.error.details.map((detail) => detail.field)).toEqual(["address.isAdmin", "people.1.role"]);
    // Record keys are data, not fields: any safe key is allowed.
    expect(await call(nested, { address: { city: "Lahore" }, tags: { anything: "x" } })).toEqual({ ok: true, data: "ok" });
  });

  it("rejects MongoDB operators hidden in input (SRD 2.4)", async () => {
    expect((await call(echo, { name: { $ne: "" } })).ok).toBe(false);
    expect((await call(echo, { name: "Ayesha", tags: { $where: "1" } })).ok).toBe(false);
    expect((await call(echo, { name: "Ayesha", tags: { "a.b": "x" } })).ok).toBe(false);
  });

  it("refuses signed-out callers (401) and the wrong role (403) before any database work", async () => {
    const prepare = vi.fn(async () => undefined);
    const signedOut = await call(leadsOnly, {}, { prepare });
    expect(!signedOut.ok && [signedOut.status, signedOut.error.code]).toEqual([401, "UNAUTHENTICATED"]);
    const student = await call(leadsOnly, {}, { role: "student", prepare });
    expect(!student.ok && [student.status, student.error.code]).toEqual([403, "FORBIDDEN"]);
    expect(prepare).not.toHaveBeenCalled();

    expect(await call(leadsOnly, {}, { role: "admin", prepare })).toEqual({ ok: true, data: { seenBy: "admin" } });
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("answers 503 with the standard body when the database can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await call(echo, { name: "Ayesha" }, { prepare: () => prepareDatabase(deps) });
    expect(!result.ok && [result.status, result.error.code]).toEqual([503, "DEPENDENCY_UNAVAILABLE"]);
    log.mockRestore();
  });

  it("hides unexpected handler errors behind a generic 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = { ...echo, name: "test.broken", handler: async () => Promise.reject(new Error("secret internals")) };
    const result = await call(broken, { name: "Ayesha" });
    expect(!result.ok && result.status).toBe(500);
    expect(JSON.stringify(result)).not.toContain("secret internals");
    log.mockRestore();
  });

  describe("rate limits (GUARD-03, GUARD-16)", () => {
    it("lets exactly 5 of 30 parallel requests from one IP through, with Retry-After", async () => {
      const limited = { ...echo, name: "test.limited", rateLimit: { limit: 5, windowMs: 10 * MINUTE_MS } };
      const results = await Promise.all(Array.from({ length: 30 }, () => call(limited, { name: "Ayesha" }, { ip: "203.0.113.9" })));
      expect(results.filter((result) => result.ok)).toHaveLength(5);
      const refused = results.find((result) => !result.ok);
      expect(refused && !refused.ok && [refused.status, refused.error.code]).toEqual([429, "RATE_LIMITED"]);
      expect(refused && !refused.ok && refused.retryAfterSeconds).toBeGreaterThan(0);
      // Another IP is not affected.
      expect((await call(limited, { name: "Ayesha" }, { ip: "203.0.113.10" })).ok).toBe(true);
    });
  });

  describe("audit log (AUD-01)", () => {
    beforeEach(async () => {
      await AuditEntryModel.collection.deleteMany({});
    });

    it("records actor ID and role, IP, user agent and requestId", async () => {
      await recordAudit({
        actor: actorOf({ id: "user-admin", role: "admin", status: "active", permissions: permissionsFor("admin"), sessionId: "session-admin" }),
        action: "lead.status_changed",
        targetType: "lead",
        targetId: "lead-1",
        meta: { requestId: "req-a", ip: "203.0.113.1", userAgent: "Firefox" },
        before: { status: "new" },
        after: { status: "contacted" },
      });
      const entry = await AuditEntryModel.findOne({ action: "lead.status_changed" }).lean();
      expect(entry).toMatchObject({
        actor: { type: "user", id: "user-admin", role: "admin" },
        targetId: "lead-1",
        ip: "203.0.113.1",
        userAgent: "Firefox",
        requestId: "req-a",
        before: { status: "new" },
      });
      expect(entry?.createdAt).toBeInstanceOf(Date);
    });

    it("can't be changed or deleted through the app", async () => {
      await recordAudit({ actor: { type: "guest" }, action: "test.event", targetType: "test" });
      await expect(AuditEntryModel.updateOne({ action: "test.event" }, { $set: { action: "x" } })).rejects.toThrow(/append-only/);
      await expect(AuditEntryModel.deleteMany({})).rejects.toThrow(/append-only/);
      await expect(AuditEntryModel.bulkWrite([{ deleteMany: { filter: {} } }])).rejects.toThrow(/append-only/);
      const entry = await AuditEntryModel.findOne({ action: "test.event" });
      await expect(entry?.deleteOne()).rejects.toThrow(/append-only/);
      await expect(entry?.updateOne({ $set: { action: "x" } })).rejects.toThrow(/append-only/);
      expect(await AuditEntryModel.countDocuments({ action: "test.event" })).toBe(1);
    });
  });
});
