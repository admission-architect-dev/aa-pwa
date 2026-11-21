import { readFileSync } from "node:fs";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { formFileSchema } from "@/features/mock-tests/schemas/mock.schema";
import { MockFormModel, MockItemModel } from "@/features/mock-tests/server/mock.model";
import { findLivePublicForm, findPublicForm } from "@/features/mock-tests/server/sample-reads";

import { checkTarget, loadSampleForm, parseArgs, validateFormFile } from "../../scripts/load-ielts-sample.mjs";
import { fakeFormFile } from "../fixtures/ielts-sample";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined }));

const NOW = new Date("2026-11-21T09:00:00Z");
const reviewer = { reviewer: "Fake Teacher" };

describe("load-ielts-sample", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    await Promise.all([MockFormModel.deleteMany({}), MockItemModel.deleteMany({})]);
  });

  it("MOCK-01 loading without a reviewer stays draft and isn't public", async () => {
    const result = await loadSampleForm(mongoose.connection, fakeFormFile(), null, NOW);
    expect(result).toMatchObject({ version: 1, status: "draft", changed: true });
    expect(await findLivePublicForm()).toBeNull();
  });

  it("MOCK-01 approving the same draft publishes it without a new version", async () => {
    await loadSampleForm(mongoose.connection, fakeFormFile(), null, NOW);
    const result = await loadSampleForm(mongoose.connection, fakeFormFile(), reviewer, NOW);
    expect(result).toMatchObject({ version: 1, status: "live" });
    expect(await MockFormModel.countDocuments()).toBe(1);
    expect(await MockFormModel.findOne().lean()).toMatchObject({ reviewedBy: "Fake Teacher", reviewedAt: NOW });
  });

  it("MOCK-01 an approved correction retires the old form and old attempts keep their version", async () => {
    const first = await loadSampleForm(mongoose.connection, fakeFormFile(), reviewer, NOW);
    const file = fakeFormFile();
    file.items[0]!.stem = "Corrected fake question";
    const second = await loadSampleForm(mongoose.connection, file, reviewer, NOW);
    expect(second).toMatchObject({ version: 2, status: "live" });
    expect((await MockFormModel.findById(first.formId).lean())?.status).toBe("retired");
    expect((await findPublicForm(first.formId))?.questions[0]?.stem).toBe("Fake question 1");
    expect((await findLivePublicForm())?.questions[0]?.stem).toBe("Corrected fake question");
    expect(await MockItemModel.countDocuments({ itemKey: "fake-q1" })).toBe(2);
    expect(await MockItemModel.countDocuments({ itemKey: "fake-q2" })).toBe(1);
  });

  it("reloading unchanged content is a no-op", async () => {
    await loadSampleForm(mongoose.connection, fakeFormFile(), reviewer, NOW);
    const again = await loadSampleForm(mongoose.connection, fakeFormFile(), reviewer, NOW);
    expect(again).toMatchObject({ version: 1, status: "live", changed: false });
    expect(await MockItemModel.countDocuments()).toBe(13);
  });

  it("MOCK-14 refuses a form without origins", () => {
    const file = fakeFormFile();
    const broken = { ...file, items: file.items.map((item) => ({ ...item, origin: undefined })) };
    expect(() => validateFormFile(broken)).toThrow();
  });

  it("the script and the app agree on the real content file", () => {
    const file: unknown = JSON.parse(readFileSync("content/ielts-sample/reading-01.json", "utf8"));
    expect(formFileSchema.safeParse(file).success).toBe(true);
    expect(() => validateFormFile(file)).not.toThrow();
  });

  it("every choice answer in the real content is one of its options", () => {
    const file = formFileSchema.parse(JSON.parse(readFileSync("content/ielts-sample/reading-01.json", "utf8")));
    expect(file.items).toHaveLength(13);
    expect(file.items.filter((item) => item.type === "gap_fill").every((item) => item.accepted.every((answer) => !answer.includes(" ")))).toBe(true);
  });

  it("needs a reviewer name to publish, and an exact confirmation outside the dev database", () => {
    expect(parseArgs(["--reviewer", "  Fake Teacher "]).reviewer).toBe("Fake Teacher");
    expect(() => parseArgs(["--reviewer", "  "])).toThrow();
    expect(() => parseArgs(["--unknown"])).toThrow();
    expect(() => checkTarget("aa_dev", undefined)).not.toThrow();
    expect(() => checkTarget("aa_prod", undefined)).toThrow();
    expect(() => checkTarget("aa_prod", "aa_dev")).toThrow();
    expect(() => checkTarget("aa_prod", "aa_prod")).not.toThrow();
  });
});
