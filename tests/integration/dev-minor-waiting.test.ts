import { createHash } from "node:crypto";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ADULT_AGE, statusAfterEmailConfirmed } from "@/lib/auth/user.model";
import { ageOn as appAgeOn } from "@/lib/time/age";

import { ageOn, checkDevTarget, dateOfBirthForAge, parseArgs, setWaiting } from "../../scripts/dev-minor-waiting.mjs";
import { startTestDb } from "../helpers/test-db";

const NOW = new Date("2026-12-05T10:00:00Z");

describe("dev-minor-waiting dev command", () => {
  let stop: () => Promise<void>;
  const db = () => mongoose.connection.db!;

  beforeAll(async () => {
    ({ stop } = await startTestDb());
  });
  afterAll(async () => {
    await stop();
  });
  beforeEach(async () => {
    await Promise.all(["users", "guardianLinks", "guardianInvites", "auditLog"].map((name) => db().collection(name).deleteMany({})));
    await db().collection("users").insertMany([
      { _id: "teen" as never, email: "teen@example.com", role: "student", status: "active", dateOfBirth: "2008-01-01", emailVerified: true },
      { _id: "mum" as never, email: "mum@example.com", role: "parent", status: "active", dateOfBirth: "1980-01-01", emailVerified: true },
    ]);
    await db().collection("guardianLinks").insertOne({ _id: "l1" as never, guardianId: "mum", studentId: "teen", status: "accepted" });
    await db().collection("guardianInvites").insertOne({ _id: "old" as never, studentId: "teen", guardianEmail: "x@example.com", tokenHash: "h", expiresAt: new Date("2026-12-10"), usedAt: null, createdAt: NOW });
  });

  it("refuses anything but aa_dev, and staging or production", () => {
    expect(() => checkDevTarget("aa_dev", {})).not.toThrow();
    expect(() => checkDevTarget("aa_staging", {})).toThrow(/Refusing/);
    expect(() => checkDevTarget("aa_dev", { APP_ENV: "production" })).toThrow(/Refusing/);
    expect(() => checkDevTarget("aa_dev", { APP_ENV: "Staging" })).toThrow(/Refusing/);
  });

  it("parses the emails and age, and rejects adults and bad input", () => {
    expect(parseArgs(["Teen@Example.com", "--guardian", "Mum@example.com"])).toEqual({ studentEmail: "teen@example.com", guardianEmail: "mum@example.com", age: 16, check: false });
    expect(() => parseArgs(["teen@example.com"])).toThrow(/Usage/);
    expect(() => parseArgs(["teen@example.com", "--guardian", "mum@example.com", "--age", "18"])).toThrow(/--age/);
    expect(() => parseArgs(["a@b.co", "--guardian", "a@b.co"])).toThrow(/different/);
  });

  it("makes a date of birth the app reads as that age, and under 18", () => {
    for (const age of [13, 16, 17]) {
      const dob = dateOfBirthForAge(age, NOW);
      expect(appAgeOn(dob, NOW)).toBe(age);
      expect(ageOn(dob, NOW)).toBe(age);
      expect(statusAfterEmailConfirmed(dob, NOW)).toBe("pending_guardian_consent");
    }
    expect(ADULT_AGE).toBe(18);
  });

  it("writes the same fields the real flow does: date of birth, waiting status, one live hashed invite, no accepted link", async () => {
    const result = await setWaiting(db(), { studentEmail: "teen@example.com", guardianEmail: "mum@example.com", age: 16, check: false }, NOW);
    const teen = await db().collection("users").findOne({ _id: "teen" as never });
    expect(teen?.status).toBe("pending_guardian_consent");
    expect(appAgeOn(teen?.dateOfBirth as string, NOW)).toBe(16);
    const live = await db().collection("guardianInvites").find({ studentId: "teen", usedAt: null }).toArray();
    expect(live).toHaveLength(1);
    expect(live[0]!.guardianEmail).toBe("mum@example.com");
    expect(live[0]!.tokenHash).toBe(createHash("sha256").update(result.token, "utf8").digest("hex"));
    expect((live[0]!.expiresAt as Date).getTime() - NOW.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    expect((await db().collection("guardianInvites").findOne({ _id: "old" as never }))?.usedAt).toEqual(NOW);
    expect((await db().collection("guardianLinks").findOne({ _id: "l1" as never }))?.status).toBe("revoked");
    expect(await db().collection("auditLog").countDocuments({ targetId: "teen" })).toBe(1);
  });

  it("keeps a date of birth that already gives the age", async () => {
    await db().collection("users").updateOne({ _id: "teen" as never }, { $set: { dateOfBirth: "2010-08-25" } });
    const result = await setWaiting(db(), { studentEmail: "teen@example.com", guardianEmail: "mum@example.com", age: 16, check: false }, NOW);
    expect(result.dateOfBirth).toBe("2010-08-25");
  });

  it("refuses when the roles are wrong", async () => {
    await expect(setWaiting(db(), { studentEmail: "mum@example.com", guardianEmail: "teen@example.com", age: 16, check: false }, NOW)).rejects.toThrow(/not a student/);
  });
});
