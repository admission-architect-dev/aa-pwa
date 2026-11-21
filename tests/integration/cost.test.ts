import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { getCostEditor, publishCostDraftDefinition, saveCostDraftDefinition } from "@/features/cost/server/cost-admin";
import { CostRateTableModel } from "@/features/cost/server/cost-rate-table.model";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { calculateCostDefinition, findActiveTable } from "@/features/cost/server/cost-service";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import { fakeQuestions, firstOptions } from "../fixtures/cost-rate-table.fixture";
import { call, clockState, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
const cacheMocks = vi.hoisted(() => ({ updateTag: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: cacheMocks.updateTag }));
vi.mock("@/lib/auth/session", async () => {
  const { permissionsFor, isRole } = await import("@/lib/permissions/roles");
  return {
    getSessionUser: async (headers: Headers) => {
      const id = headers.get("x-test-user");
      const role = headers.get("x-test-role");
      if (!id || !role || !isRole(role)) return null;
      return { id, role, status: "active", permissions: permissionsFor(role), sessionId: `session-${id}` };
    },
  };
});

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
    status: "published" as const,
    effectiveFrom,
    sourceNote: "Fake test rates",
    cityTiers: [...UK_COST_STRUCTURE.cityTiers],
    categories: [...UK_COST_STRUCTURE.categories],
    questions,
    publishedBy: "test",
    publishedAt: effectiveFrom,
  });
}

const owner = { headers: { "x-test-user": "owner-1", "x-test-role": "super_admin" } };

/** Fake pounds for every cell: £1.00 × multiplier. */
function allAmounts(multiplier = 1): Record<string, string> {
  const amounts: Record<string, string> = {};
  for (const question of UK_COST_STRUCTURE.questions) {
    for (const option of question.options) {
      for (const tier of UK_COST_STRUCTURE.cityTiers) amounts[`${question.key}:${option.key}:${tier.key}`] = `${multiplier}.00`;
    }
  }
  return amounts;
}

const pktDate = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(date);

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

    it("a later correction isn't undone when an older scheduled version's date arrives", async () => {
      await published(2, new Date(clockState.now.getTime() + 5 * DAY_MS), 2);
      await published(3, new Date(clockState.now.getTime() - 1000), 3);
      clockState.now = new Date(clockState.now.getTime() + 6 * DAY_MS);
      expect((await findActiveTable("GB", deps.clock))?.version).toBe(3);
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

    it("save() can't change a published row, however the document was obtained", async () => {
      const created = await published(1, new Date(clockState.now.getTime() - DAY_MS));
      created.sourceNote = "changed";
      await expect(created.save()).rejects.toThrow();
      const partial = await CostRateTableModel.findById(created._id).select("sourceNote");
      if (!partial) throw new Error("missing");
      partial.sourceNote = "changed";
      await expect(partial.save()).rejects.toThrow();
      const draft = await CostRateTableModel.create({ country: "GB", currency: "GBP", status: "draft" as const, sourceNote: "draft" });
      const loaded = await CostRateTableModel.findById(draft._id);
      if (!loaded) throw new Error("missing");
      await CostRateTableModel.updateOne({ _id: draft._id }, { $set: { status: "published", version: 2 } });
      loaded.sourceNote = "changed";
      await expect(loaded.save()).rejects.toThrow();
      expect((await CostRateTableModel.findById(created._id).lean())?.sourceNote).toBe("Fake test rates");
      expect((await CostRateTableModel.findById(draft._id).lean())?.sourceNote).toBe("draft");
    });

    it("allows only one version number per country and one draft", async () => {
      await published(1, new Date(clockState.now.getTime() - DAY_MS));
      await expect(published(1, clockState.now)).rejects.toThrow(/duplicate/i);
      const draft = { country: "GB", currency: "GBP", status: "draft" as const, sourceNote: "", cityTiers: [], categories: [], questions: [] };
      await CostRateTableModel.create(draft);
      await expect(CostRateTableModel.create(draft)).rejects.toThrow(/duplicate/i);
    });
  });

  describe("Super Admin draft and publish", () => {
    const draftInput = (multiplier = 1) => ({
      sourceNote: "Fake source",
      effectiveDate: pktDate(clockState.now),
      amounts: allAmounts(multiplier),
      baseVersion: null as number | null,
      baseDraftUpdatedAt: null as string | null,
    });

    /** Saves as someone who has just opened the editor. */
    async function saveDraft(input: ReturnType<typeof draftInput>, who = owner) {
      const editor = await getCostEditor(clockState.now);
      return call(saveCostDraftDefinition, { ...input, baseVersion: editor.latestVersion, baseDraftUpdatedAt: editor.draftUpdatedAt }, deps, who);
    }

    async function saveAndPublish(multiplier = 1) {
      const saved = await saveDraft(draftInput(multiplier));
      if (!saved.ok) throw new Error(saved.error.message);
      return call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: saved.data.draftUpdatedAt }, deps, owner);
    }

    it("refuses signed-out callers (401), and Admins and Mentors (403)", async () => {
      const out = await call(saveCostDraftDefinition, draftInput(), deps);
      expect(!out.ok && out.status).toBe(401);
      for (const role of ["admin", "mentor"]) {
        const refused = await call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: clockState.now.toISOString() }, deps, { headers: { "x-test-user": "u", "x-test-role": role } });
        expect(!refused.ok && refused.status).toBe(403);
      }
    });

    it("saves exact pence and reports a bad amount on its own field", async () => {
      const key = "gym:budget:suburbs";
      const bad = await saveDraft({ ...draftInput(), amounts: { ...allAmounts(), [key]: "12.345" } });
      expect(!bad.ok && bad.error.details[0]?.field).toBe(`amounts.${key}`);
      await saveDraft({ ...draftInput(), amounts: { ...allAmounts(), [key]: "19.99" } });
      const editor = await getCostEditor(clockState.now);
      expect(editor.amounts[key]).toBe("19.99");
      expect(await CostRateTableModel.countDocuments({ status: "draft" })).toBe(1);
    });

    it("refuses an amount for an option that doesn't exist", async () => {
      const outcome = await saveDraft({ ...draftInput(), amounts: { "gym:yacht:suburbs": "1.00" } });
      expect(!outcome.ok && outcome.status).toBe(400);
    });

    it("won't publish an incomplete draft, one with no source, or a past date", async () => {
      const incomplete = await saveDraft({ ...draftInput(), amounts: { "gym:none:suburbs": "0" } });
      if (!incomplete.ok) throw new Error("save failed");
      const missing = await call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: incomplete.data.draftUpdatedAt }, deps, owner);
      expect(!missing.ok && missing.status).toBe(400);
      const noSource = await saveDraft({ ...draftInput(), sourceNote: "" });
      if (!noSource.ok) throw new Error("save failed");
      expect((await call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: noSource.data.draftUpdatedAt }, deps, owner)).ok).toBe(false);
      const past = await saveDraft({ ...draftInput(), effectiveDate: pktDate(new Date(clockState.now.getTime() - 2 * DAY_MS)) });
      if (!past.ok) throw new Error("save failed");
      expect((await call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: past.data.draftUpdatedAt }, deps, owner)).ok).toBe(false);
      expect(await CostRateTableModel.countDocuments({ status: "published" })).toBe(0);
    });

    it("publishes the next version, audits it, refreshes the cache, and keeps the old version", async () => {
      cacheMocks.updateTag.mockClear();
      expect(await saveAndPublish(1)).toMatchObject({ ok: true, data: { version: 1 } });
      clockState.now = new Date(clockState.now.getTime() + DAY_MS);
      expect(await saveAndPublish(2)).toMatchObject({ ok: true, data: { version: 2 } });
      const outcome = await call(calculateCostDefinition, request(), deps);
      expect(outcome.ok && outcome.data.version).toBe(2);
      expect(outcome.ok && outcome.data.totalMinor).toBe(1600);
      const first = await CostRateTableModel.findOne({ version: 1 }).lean();
      expect(first?.questions[0]?.options[0]?.amountsMinor.suburbs).toBe(100);
      expect(cacheMocks.updateTag).toHaveBeenCalledWith("cost-rates");
      expect(await AuditEntryModel.countDocuments({ action: "cost.published", "actor.id": "owner-1" })).toBeGreaterThanOrEqual(2);
    });

    it("two simultaneous publishes make one version", async () => {
      const saved = await saveDraft(draftInput());
      if (!saved.ok) throw new Error("save failed");
      const results = await Promise.all([
        call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: saved.data.draftUpdatedAt }, deps, owner),
        call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: saved.data.draftUpdatedAt }, deps, owner),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({ status: 409 });
      expect(await CostRateTableModel.countDocuments({ status: "published" })).toBe(1);
      expect(await CostRateTableModel.countDocuments({ status: "draft" })).toBe(0);
    });

    it("won't publish a draft someone else changed after you saved it", async () => {
      const mine = await saveDraft(draftInput(1));
      if (!mine.ok) throw new Error("save failed");
      await new Promise((resolve) => setTimeout(resolve, 5));
      await saveDraft(draftInput(3), { headers: { "x-test-user": "owner-2", "x-test-role": "super_admin" } });
      const outcome = await call(publishCostDraftDefinition, { baseVersion: (await getCostEditor(clockState.now)).latestVersion, draftUpdatedAt: mine.data.draftUpdatedAt }, deps, owner);
      expect(!outcome.ok && outcome.status).toBe(409);
    });

    it("a stale editor can't overwrite a newer published version or a colleague's draft", async () => {
      const stale = await getCostEditor(clockState.now);
      await saveAndPublish(2);
      const overwrite = await call(saveCostDraftDefinition, { ...draftInput(1), baseVersion: stale.latestVersion, baseDraftUpdatedAt: stale.draftUpdatedAt }, deps, owner);
      expect(!overwrite.ok && overwrite.status).toBe(409);
      expect(await CostRateTableModel.countDocuments({ status: "draft" })).toBe(0);

      const opened = await getCostEditor(clockState.now);
      await saveDraft(draftInput(3), { headers: { "x-test-user": "owner-2", "x-test-role": "super_admin" } });
      const clobber = await call(saveCostDraftDefinition, { ...draftInput(1), baseVersion: opened.latestVersion, baseDraftUpdatedAt: opened.draftUpdatedAt }, deps, owner);
      expect(!clobber.ok && clobber.status).toBe(409);
      expect((await getCostEditor(clockState.now)).amounts["gym:none:suburbs"]).toBe("3.00");
    });

    it("won't publish a draft based on an older version", async () => {
      const saved = await saveDraft(draftInput(1));
      if (!saved.ok) throw new Error("save failed");
      await published(1, clockState.now);
      const outcome = await call(publishCostDraftDefinition, { baseVersion: null, draftUpdatedAt: saved.data.draftUpdatedAt }, deps, owner);
      expect(!outcome.ok && outcome.status).toBe(409);
    });

    it("ignores stored amounts for options that no longer exist, so saving still works", async () => {
      await saveDraft(draftInput(1));
      await CostRateTableModel.collection.updateOne({ status: "draft" }, { $set: { "questions.0.options.0.key": "renamed_option" } });
      const editor = await getCostEditor(clockState.now);
      expect(Object.keys(editor.amounts).some((key) => key.includes("renamed_option"))).toBe(false);
      const outcome = await call(saveCostDraftDefinition, { ...draftInput(1), amounts: editor.amounts, baseVersion: editor.latestVersion, baseDraftUpdatedAt: editor.draftUpdatedAt }, deps, owner);
      expect(outcome.ok).toBe(true);
    });

    it("shows which version is live and which is scheduled", async () => {
      await published(1, new Date(clockState.now.getTime() - DAY_MS));
      await published(2, new Date(clockState.now.getTime() + 5 * DAY_MS));
      expect(await getCostEditor(clockState.now)).toMatchObject({ liveVersion: 1, scheduledVersion: 2 });
    });

    it("starts the editor from the latest published amounts", async () => {
      await saveAndPublish(4);
      const editor = await getCostEditor(clockState.now);
      expect(editor.amounts["gym:none:suburbs"]).toBe("4.00");
      expect(editor.latestVersion).toBe(1);
      expect(editor.hasDraft).toBe(false);
    });
  });
});
