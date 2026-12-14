import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ROLES } from "@/lib/permissions/roles";

import { ASSIGNABLE_ROLES, checkDevTarget, parseArgs, setRole } from "../../scripts/make-admin.mjs";
import { startTestDb } from "../helpers/test-db";

const NOW = new Date("2026-11-21T10:00:00Z");

describe("make-admin dev command", () => {
  let stop: () => Promise<void>;
  const db = () => mongoose.connection.db!;

  beforeAll(async () => {
    ({ stop } = await startTestDb());
  });
  afterAll(async () => {
    await stop();
  });
  beforeEach(async () => {
    await Promise.all(["users", "sessions", "mfaFactors", "auditLog"].map((name) => db().collection(name).deleteMany({})));
    await db().collection("users").insertOne({ _id: "u1" as never, email: "sara@example.com", role: "student", status: "active" });
    await db().collection("sessions").insertMany([
      { _id: "s1" as never, userId: "u1" },
      { _id: "s2" as never, userId: "other" },
    ]);
    await db().collection("mfaFactors").insertOne({ _id: "u1" as never, secretSealed: "x" });
  });

  it("knows exactly the app's roles", () => {
    expect([...ASSIGNABLE_ROLES].sort()).toEqual([...ROLES].sort());
  });

  it("parses the email (trimmed, lower-case) and defaults to admin", () => {
    expect(parseArgs(["  Sara@Example.COM "])).toEqual({ email: "sara@example.com", role: "admin", resetTwoStep: false, allowStaging: false });
    expect(parseArgs(["a@b.co", "--role", "super_admin", "--reset-two-step"])).toEqual({ email: "a@b.co", role: "super_admin", resetTwoStep: true, allowStaging: false });
    expect(parseArgs(["a@b.co", "--role", "mentor", "--allow-staging"])).toEqual({ email: "a@b.co", role: "mentor", resetTwoStep: false, allowStaging: true });
  });

  it("rejects a bad email, an unknown role and unknown options", () => {
    expect(() => parseArgs([])).toThrow(/email/i);
    expect(() => parseArgs(["not-an-email"])).toThrow(/email/i);
    expect(() => parseArgs(["a@b.co", "--role", "god"])).toThrow(/role/i);
    expect(() => parseArgs(["a@b.co", "--force"])).toThrow(/option/i);
  });

  it("only runs against the aa_dev database outside staging and production", () => {
    expect(() => checkDevTarget("aa_dev", {})).not.toThrow();
    expect(() => checkDevTarget("aa_dev", { APP_ENV: "development" })).not.toThrow();
    expect(() => checkDevTarget("test", {})).toThrow(/aa_dev/);
    expect(() => checkDevTarget("aa_prod", {})).toThrow(/production/);
    expect(() => checkDevTarget("aa_dev", { APP_ENV: "production" })).toThrow(/production/);
    expect(() => checkDevTarget("aa_dev", { APP_ENV: "staging" })).toThrow(/staging/);
    expect(() => checkDevTarget("aa_staging", { APP_ENV: "staging" })).toThrow(/--allow-staging/);
    expect(() => checkDevTarget("aa_staging", {})).toThrow(/aa_dev/);
  });

  it("with --allow-staging also runs on aa_staging, and still never on production", () => {
    expect(() => checkDevTarget("aa_staging", { APP_ENV: "staging" }, true)).not.toThrow();
    expect(() => checkDevTarget("aa_staging", {}, true)).not.toThrow();
    expect(() => checkDevTarget("aa_dev", {}, true)).not.toThrow();
    expect(() => checkDevTarget("aa_production", {}, true)).toThrow(/production/);
    expect(() => checkDevTarget("aa_production", { APP_ENV: "staging" }, true)).toThrow(/production/);
    expect(() => checkDevTarget("AA_Production", {}, true)).toThrow(/production/);
    expect(() => checkDevTarget("aa_staging", { APP_ENV: "production" }, true)).toThrow(/production/);
    expect(() => checkDevTarget("test", {}, true)).toThrow(/aa_staging/);
  });

  it("changes the role, signs that user out everywhere and records it in the audit log", async () => {
    const result = await setRole(db(), { email: "sara@example.com", role: "admin", resetTwoStep: false }, NOW);
    expect(result).toEqual({ userId: "u1", before: "student", after: "admin", sessionsEnded: 1, twoStepReset: false });

    const user = await db().collection("users").findOne({ _id: "u1" as never });
    expect(user).toMatchObject({ role: "admin", updatedAt: NOW });
    expect(await db().collection("sessions").countDocuments({ userId: "u1" })).toBe(0);
    expect(await db().collection("sessions").countDocuments({ userId: "other" })).toBe(1);
    expect(await db().collection("mfaFactors").countDocuments()).toBe(1);

    const audit = await db().collection("auditLog").findOne({ action: "user.role_changed" });
    expect(audit).toMatchObject({ actor: { type: "system", job: "make-admin" }, targetType: "user", targetId: "u1", before: { role: "student" }, after: { role: "admin" } });
  });

  it("removes the two-step set-up only when asked", async () => {
    const result = await setRole(db(), { email: "sara@example.com", role: "admin", resetTwoStep: true }, NOW);
    expect(result.twoStepReset).toBe(true);
    expect(await db().collection("mfaFactors").countDocuments({ _id: "u1" as never })).toBe(0);
  });

  it("fails clearly when no account has that email", async () => {
    await expect(setRole(db(), { email: "nobody@example.com", role: "admin", resetTwoStep: false }, NOW)).rejects.toThrow(/no account/i);
    expect(await db().collection("auditLog").countDocuments()).toBe(0);
  });
});
