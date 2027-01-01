import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined }));

import { computeCostGuide } from "@/features/university-finder/server/cost-guide";
import { ratesAndWeights } from "@/features/university-finder/server/universities";
import { CourseModel } from "@/features/university-finder/server/university.model";
import { newId } from "@/lib/db/base-schema";

import { startTestDb } from "../helpers/test-db";

async function addCourses(count: number, extra: Record<string, unknown>) {
  await CourseModel.collection.insertMany(
    Array.from({ length: count }, (_, index) => ({
      _id: newId(),
      universityId: "u1",
      universityName: "Guide University",
      country: "GB",
      city: "Leeds",
      name: `Course ${index}`,
      level: "bachelors",
      subject: "business",
      durationMonths: 36,
      intakes: [],
      tuition: { amountMinor: (15_000 + index * 100) * 100, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://www.guide.ac.uk/fees", verifiedOn: new Date("2026-10-01") },
      active: true,
      universityActive: true,
      ...extra,
    })) as never[],
  );
}

describe("cost guide from the catalogue (Phase 1, step 5)", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    await mongoose.connection.collection("courses").deleteMany({});
  });

  it("uses only fees students can see, converted to PKR with the site's rates, per level", async () => {
    await addCourses(30, {});
    await addCourses(50, { active: false, tuition: { amountMinor: 1_00, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://x.ac.uk", verifiedOn: new Date() } });
    await addCourses(50, { universityActive: false, tuition: { amountMinor: 1_00, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://x.ac.uk", verifiedOn: new Date() } });
    await addCourses(25, { level: "masters", tuition: { amountMinor: 30_000_00, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://x.ac.uk", verifiedOn: new Date() } });
    await addCourses(10, { country: "CA", tuition: null });
    const { rates } = await ratesAndWeights();

    const bachelors = await computeCostGuide(["bachelors"]);
    const gb = bachelors.find((guide) => guide.country === "GB");
    expect(gb).toMatchObject({ status: "ok", courses: 30 });
    if (gb?.status === "ok") {
      expect(gb.lowPkr).toBeGreaterThanOrEqual(Math.floor(15_000 * rates.GBP / 1_000) * 1_000);
      expect(gb.typicalPkr).toBeLessThanOrEqual(Math.ceil(17_900 * rates.GBP / 1_000) * 1_000);
    }
    expect(bachelors.find((guide) => guide.country === "CA")).toEqual({ country: "CA", status: "not_enough_data", courses: 0 });

    const masters = await computeCostGuide(["masters"]);
    expect(masters.find((guide) => guide.country === "GB")).toMatchObject({ status: "ok", courses: 25, typicalPkr: Math.round((30_000 * rates.GBP) / 1_000) * 1_000 });
    expect((await computeCostGuide([])).find((guide) => guide.country === "GB")).toMatchObject({ courses: 55 });
  });

  it("counts Germany's free courses instead of skipping them, and missing fees in neither", async () => {
    const eur = (amountMinor: number) => ({ tuition: { amountMinor, currency: "EUR", academicYear: "2026/27", sourceUrl: "https://x.de", verifiedOn: new Date("2026-10-01") } });
    await addCourses(40, { country: "DE", ...eur(0) });
    await addCourses(20, { country: "DE", ...eur(3_000_00) });
    await addCourses(15, { country: "DE", tuition: null });
    const { rates } = await ratesAndWeights();
    const typicalPkr = Math.round((3_000 * rates.EUR) / 1_000) * 1_000;
    expect((await computeCostGuide(["bachelors"])).find((guide) => guide.country === "DE")).toEqual({ country: "DE", status: "ok", lowPkr: typicalPkr, typicalPkr, courses: 20, freeCourses: 40 });
  });
});
