import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { CostRateTableModel } from "@/features/cost/server/cost-rate-table.model";
import { calculateCostDefinition, findActiveTable } from "@/features/cost/server/cost-service";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import { fakeQuestions, firstOptions } from "../fixtures/cost-rate-table.fixture";
import { call, clockState, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

async function published(version: number, effectiveFrom: Date, multiplier = 1) {
  const questions = fakeQuestions().map((question) => ({
    ...question,
    options: question.options.map((option) => ({
      ...option,
      amountsMinor: Object.fromEntries(Object.entries(option.amountsMinor).map(([tier, amount]) => [tier, amount * multiplier])),
    })),
  }));
  return CostRateTableModel.create({
    country: "GB",
    currency: "GBP",
    version,
    status: "published",
    effectiveFrom,
    sourceNote: "Fake test rates",
    cityTiers: UK_COST_STRUCTURE.cityTiers,
    categories: UK_COST_STRUCTURE.categories,
    questions,
    publishedBy: "test",
    publishedAt: effectiveFrom,
  });
}

const request = () => ({ country: "GB", cityTier: "suburbs", selections: firstOptions() });

describe("COST", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    clockState.now = new Date(clockState.now.getTime() + DAY_MS);
    await CostRateTableModel.collection.deleteMany({});
    await CostRateTableModel.db.collection("rateLimits").deleteMany({});
  });

  describe("COST-01/02 calculation", () => {
    it("returns the total, four subtotals, version and date from stored rates", async () => {
      const effective = new Date(clockState.now.getTime() - DAY_MS);
      await published(1, effective);
      const outcome = await call(calculateCostDefinition, request(), deps);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.data).toMatchObject({ version: 1, currency: "GBP", totalMinor: 36_000, effectiveFrom: effective.toISOString() });
      expect(outcome.data.categories).toHaveLength(4);
    });

    it("refuses client-sent amounts and unknown options with 400", async () => {
      await published(1, new Date(clockState.now.getTime() - DAY_MS));
      const injected = await call(calculateCostDefinition, { ...request(), totalMinor: 1 }, deps);
      expect(!injected.ok && injected.status).toBe(400);
      const unknown = await call(calculateCostDefinition, { ...request(), selections: { ...firstOptions(), gym: "yacht" } }, deps);
      expect(!unknown.ok && unknown.status).toBe(400);
      const operator = await call(calculateCostDefinition, { ...request(), selections: { ...firstOptions(), $where: "1" } }, deps);
      expect(!operator.ok && operator.status).toBe(400);
    });

    it("answers 404 when no table is published", async () => {
      const outcome = await call(calculateCostDefinition, request(), deps);
      expect(!outcome.ok && outcome.status).toBe(404);
    });

    it("keeps the current table until a future one takes effect", async () => {
      await published(1, new Date(clockState.now.getTime() - DAY_MS));
      await published(2, new Date(clockState.now.getTime() + 5 * DAY_MS), 2);
      expect((await findActiveTable("GB", deps.clock))?.version).toBe(1);
      clockState.now = new Date(clockState.now.getTime() + 6 * DAY_MS);
      expect((await findActiveTable("GB", deps.clock))?.version).toBe(2);
    });

    it("has no active table when the only one is in the future", async () => {
      await published(1, new Date(clockState.now.getTime() + DAY_MS));
      expect(await findActiveTable("GB", deps.clock)).toBeNull();
    });
  });

  describe("published versions are locked", () => {
    it("can't be changed or deleted through any model path", async () => {
      const table = await published(1, new Date(clockState.now.getTime() - DAY_MS));
      await CostRateTableModel.updateOne({ _id: table._id }, { $set: { sourceNote: "changed" } });
      await CostRateTableModel.findOneAndUpdate({ _id: table._id }, { $set: { sourceNote: "changed" } });
      await CostRateTableModel.updateMany({}, { $set: { sourceNote: "changed" } });
      await CostRateTableModel.deleteOne({ _id: table._id });
      await CostRateTableModel.deleteMany({});
      await CostRateTableModel.findOneAndDelete({ _id: table._id });
      await expect(CostRateTableModel.bulkWrite([{ deleteMany: { filter: {} } }])).rejects.toThrow(/locked/);
      const loaded = await CostRateTableModel.findById(table._id);
      if (!loaded) throw new Error("the published table was deleted");
      expect(loaded.sourceNote).toBe("Fake test rates");
      loaded.sourceNote = "changed";
      await expect(loaded.save()).rejects.toThrow(/locked/);
      await expect(loaded.deleteOne()).rejects.toThrow(/locked/);
      await expect(loaded.updateOne({ $set: { sourceNote: "changed" } })).rejects.toThrow(/locked/);
    });

    it("allows only one version number per country and one draft", async () => {
      await published(1, new Date(clockState.now.getTime() - DAY_MS));
      await expect(published(1, clockState.now)).rejects.toThrow(/duplicate/i);
      const draft = { country: "GB", currency: "GBP", status: "draft", sourceNote: "", cityTiers: [], categories: [], questions: [] };
      await CostRateTableModel.create(draft);
      await expect(CostRateTableModel.create(draft)).rejects.toThrow(/duplicate/i);
    });
  });
});
