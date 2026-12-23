import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { listCatalogue, startAttemptDefinition } from "@/features/mock-engine/server/attempts";
import { ExamAttemptModel, TestFormModel } from "@/features/mock-engine/server/engine.model";
import type { FeatureKey, ProductType } from "@/features/payments/constants/payment.constants";
import { isForSale } from "@/features/payments/server/catalog";
import { EntitlementModel, PriceModel, ProductModel } from "@/features/payments/server/payment.model";
import { showFullSpeaking, startSpeakingDefinition } from "@/features/speaking-ai/server/speaking";
import { tutorAllowance } from "@/features/test-prep-tutor/server/tutor";

import { makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const NOW = new Date("2026-12-24T09:00:00Z");
const time = movableClock(NOW.toISOString());
let deps: ReturnType<typeof testDeps>["deps"];

async function sell(featureKey: FeatureKey, { active = true, type = "digital" as ProductType, price = true, validFrom = "2026-01-01", validTo = null as string | null } = {}) {
  const [product] = await ProductModel.create([
    { sku: `p-${crypto.randomUUID().slice(0, 8)}`, name: "Example premium", description: "", type, grants: [{ featureKey, quantity: null, validityDays: 30 }], periodDays: null, active, createdAt: NOW, updatedAt: NOW },
  ]);
  if (price) await PriceModel.create([{ productId: product!._id, currency: "PKR", amountMinor: 100_000, validFrom: new Date(validFrom), validTo: validTo ? new Date(validTo) : null, createdAt: NOW }]);
}

const grant = (userId: string, featureKey: FeatureKey) =>
  EntitlementModel.create([{ userId, featureKey, quantity: null, used: 0, scope: null, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: null, revokedAt: null, reminderSentAt: null, createdAt: NOW }]);

async function form(title: string, free: boolean): Promise<string> {
  const id = crypto.randomUUID();
  await TestFormModel.collection.insertOne({
    _id: id as never, formKey: crypto.randomUUID(), version: 1, exam: "IELTS", mode: "full", title, description: "", free, status: "live",
    sections: [{ key: "reading", title: "Reading", minutes: 60, questionIds: [crypto.randomUUID()], poolCount: 0, routeFrom: null }], createdAt: NOW, updatedAt: NOW,
  });
  return id;
}

describe("premium stays hidden until it is for sale (owner, 24 Dec 2026)", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("for sale means active, sold on the Payments page, and with a price that applies now", async () => {
    expect(await isForSale(["mock_premium"], NOW)).toBe(false);
    await sell("mock_premium", { active: false });
    await sell("mock_premium", { price: false });
    await sell("mock_premium", { validFrom: "2027-01-01" });
    await sell("mock_premium", { validTo: "2026-12-01" });
    await sell("mock_premium", { type: "service" });
    expect(await isForSale(["mock_premium"], NOW)).toBe(false);
    await sell("mock_premium");
    expect(await isForSale(["mock_premium"], NOW)).toBe(true);
    expect(await isForSale(["speaking_premium"], NOW)).toBe(false);
    expect(await isForSale(["ai_premium", "mock_premium"], NOW)).toBe(true);
  });

  it("locked tests are left out until then, except one the student has already started", async () => {
    const student = await makeUser("student");
    await form("Free test", true);
    const locked = await form("Locked test", false);
    const titles = async () => (await listCatalogue(student, NOW)).map((item) => `${item.title}: ${item.access}`);
    expect(await titles()).toEqual(["Free test: free"]);
    expect(await runAs(startAttemptDefinition, { formId: locked }, student, deps)).toMatchObject({ ok: false, status: 402, message: "This test isn't available yet." });

    await ExamAttemptModel.collection.insertOne({ _id: crypto.randomUUID() as never, userId: student.id, formId: locked, status: "in_progress", freeKey: null });
    expect(await titles()).toEqual(["Free test: free", "Locked test: locked"]);
    await ExamAttemptModel.collection.deleteMany({});

    await sell("mock_premium");
    expect(await titles()).toEqual(["Free test: free", "Locked test: locked"]);
    // The access check itself hasn't changed.
    expect(await runAs(startAttemptDefinition, { formId: locked }, student, deps)).toMatchObject({ ok: false, status: 402, message: "This test is part of Premium mock tests." });
  });

  it("a student who already has premium keeps their tests while nothing is for sale", async () => {
    const student = await makeUser("student");
    await form("Locked test", false);
    await grant(student.id, "mock_premium");
    expect((await listCatalogue(student, NOW)).map((item) => item.access)).toEqual(["premium"]);
  });

  it("the Full Speaking test shows to students who have it, or to everyone once it is for sale", async () => {
    const [student, owner] = [await makeUser("student"), await makeUser("student")];
    await grant(owner.id, "speaking_premium");
    expect(await showFullSpeaking(student, NOW)).toBe(false);
    expect(await showFullSpeaking(owner, NOW)).toBe(true);
    expect(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps)).toMatchObject({ ok: false, status: 402, message: "Full Speaking tests aren't available yet." });
    await sell("speaking_premium");
    expect(await showFullSpeaking(student, NOW)).toBe(true);
    expect(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps)).toMatchObject({ ok: false, status: 402, message: "Full Speaking tests are part of Speaking premium." });
  });

  it("the AI tutor knows when either product that raises its limit is for sale", async () => {
    const student = await makeUser("student");
    expect(await tutorAllowance(student.id, NOW)).toMatchObject({ limit: 5, premium: false, premiumForSale: false });
    await sell("ai_premium");
    expect(await tutorAllowance(student.id, NOW)).toMatchObject({ limit: 5, premium: false, premiumForSale: true });
  });
});
