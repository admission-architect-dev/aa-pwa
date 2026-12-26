import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { catalogueRelabelJobDefinition } from "@/features/university-finder/server/catalogue-relabel";
import { CourseModel } from "@/features/university-finder/server/university.model";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { newId } from "@/lib/db/base-schema";
import type { ServerDeps } from "@/lib/server-deps";

import { call, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined }));

const JOB = { authorization: "Bearer test-job-secret-that-is-long-enough-000" };

async function addCourse(name: string, level: string, qualificationType: string | null, features: string[] = [], durationMonths = 48) {
  await CourseModel.collection.insertOne({
    _id: newId() as never,
    universityId: "u1",
    universityName: "Relabel University",
    country: "GB",
    city: "Leeds",
    name,
    level,
    subject: "engineering",
    durationMonths,
    intakes: [],
    tuition: null,
    active: true,
    qualificationType,
    features,
  });
}

describe("one-time Integrated Master's relabel (QA 17 Dec)", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;
  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
  });
  afterAll(async () => db.stop());
  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
    await addCourse("MEng Civil Engineering", "bachelors", "MEng");
    await addCourse("MSci Physics", "masters", "MSci (Hons)");
    await addCourse("MPhil Economics", "masters", "MPhil");
    await addCourse("BEng Civil Engineering", "bachelors", "BEng");
    await addCourse("Engineering foundation", "foundation", "MEng");
    await addCourse("No type", "bachelors", null);
    // As on production (18 Dec): Discover Uni rows say "Degree" and carry the marker in features.
    await addCourse("MPharm Pharmacy", "bachelors", "Degree", ["year abroad option", "integrated master's (undergraduate)"]);
    await addCourse("BEng Mechanical Engineering (with integrated Foundation Year)", "bachelors", "Degree", ["includes foundation year"]);
    // Irtaza, 18 Dec: Scottish MAs are first degrees, so they stay Bachelor's even with the marker.
    await addCourse("MA(SocSci) Politics", "bachelors", "Degree", ["integrated master's (undergraduate)"]);
    await addCourse("MA (Hons) History", "bachelors", "Degree", ["integrated master's (undergraduate)"]);
  });

  it("needs the job secret", async () => {
    const outcome = await call(catalogueRelabelJobDefinition, {}, deps);
    expect(outcome.ok).toBe(false);
  });

  it("only counts by default and changes nothing", async () => {
    const outcome = await call(catalogueRelabelJobDefinition, {}, deps, { headers: JOB });
    expect(outcome).toMatchObject({ ok: true, data: { applied: false, fromBachelors: 2, fromMasters: 1, changed: 0 } });
    expect(await CourseModel.countDocuments({ level: "integrated_masters" })).toBe(0);
  });

  it("leaves a Master's of 24 months or less alone unless it is marked integrated (Irtaza, 26 Dec)", async () => {
    await CourseModel.collection.deleteMany({});
    await addCourse("MArch Architecture", "masters", "MArch", [], 24);
    await addCourse("MArch long", "masters", "MArch", [], 48);
    await addCourse("MArch marked", "masters", "MArch", ["integrated master's (undergraduate)"], 24);
    await addCourse("Integrated named", "masters", "Integrated Master's", [], 24);
    await addCourse("MEng short", "bachelors", "MEng", [], 24);
    const outcome = await call(catalogueRelabelJobDefinition, { apply: "yes" }, deps, { headers: JOB });
    expect(outcome).toMatchObject({ ok: true, data: { fromBachelors: 1, fromMasters: 3, changed: 4 } });
    expect(await CourseModel.find({ level: "masters" }).distinct("name")).toEqual(["MArch Architecture"]);
  });

  it("with apply=yes relabels just those courses, records it, and finds nothing the second time", async () => {
    const outcome = await call(catalogueRelabelJobDefinition, { apply: "yes" }, deps, { headers: JOB });
    expect(outcome).toMatchObject({ ok: true, data: { applied: true, changed: 3 } });
    const levels = Object.fromEntries((await CourseModel.find({}, { name: 1, level: 1 }).lean()).map((course) => [course.name, course.level]));
    expect(levels).toEqual({
      "MEng Civil Engineering": "integrated_masters",
      "MSci Physics": "integrated_masters",
      "MPhil Economics": "masters",
      "BEng Civil Engineering": "bachelors",
      "Engineering foundation": "foundation",
      "No type": "bachelors",
      "MPharm Pharmacy": "integrated_masters",
      "BEng Mechanical Engineering (with integrated Foundation Year)": "bachelors",
      "MA(SocSci) Politics": "bachelors",
      "MA (Hons) History": "bachelors",
    });
    expect(await AuditEntryModel.countDocuments({ action: "catalogue.relabel_integrated_masters" })).toBe(1);
    const again = await call(catalogueRelabelJobDefinition, { apply: "yes" }, deps, { headers: JOB });
    expect(again).toMatchObject({ ok: true, data: { applied: true, fromBachelors: 0, fromMasters: 0, changed: 0 } });
  });

  it("refuses any other apply value", async () => {
    const outcome = await call(catalogueRelabelJobDefinition, { apply: "true" }, deps, { headers: JOB });
    expect(outcome.ok).toBe(false);
    expect(await CourseModel.countDocuments({ level: "integrated_masters" })).toBe(0);
  });
});
