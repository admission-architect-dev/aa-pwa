import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createCouponDefinition, createProductDefinition, setPriceDefinition } from "@/features/payments/server/catalog";
import { startCheckoutDefinition } from "@/features/payments/server/checkout";
import { consumeEntitlement, hasEntitlement, requireEntitlement } from "@/features/payments/server/entitlements";
import { sandboxWebhook } from "@/features/payments/server/gateways";
import { downloadInvoiceDefinition } from "@/features/payments/server/invoices";
import { runPaymentsJob } from "@/features/payments/server/payment-jobs";
import { CouponModel, EntitlementModel, InvoiceModel, OrderModel } from "@/features/payments/server/payment.model";
import { refundOrderDefinition } from "@/features/payments/server/refunds";
import { handleWebhook, sandboxPayDefinition } from "@/features/payments/server/webhook";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors/app-error";
import { DAY_MS } from "@/lib/time/clock";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-11-24T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let superAdmin: SessionUser;

async function product(overrides: Record<string, unknown> = {}, prices: [string, string][] = [["PKR", "5000"]]): Promise<string> {
  const { id } = expectOk(
    await runAs(
      createProductDefinition,
      { sku: `p-${crypto.randomUUID().slice(0, 8)}`, name: "IELTS premium", description: "", type: "digital", grants: [{ featureKey: "mock_premium", quantity: null, validityDays: 30 }], periodDays: null, ...overrides },
      superAdmin,
      deps,
    ),
  );
  for (const [currency, amount] of prices) expectOk(await runAs(setPriceDefinition, { productId: id, currency, amount }, superAdmin, deps));
  return id;
}

async function checkout(user: SessionUser, productId: string, extra: Record<string, unknown> = {}) {
  return runAs(startCheckoutDefinition, { productId, idempotencyKey: crypto.randomUUID(), ...extra }, user, deps);
}

async function pay(orderId: string, overrides: { amountMinor?: number; id?: string } = {}) {
  const order = await OrderModel.findById(orderId).lean();
  const { rawBody, headers } = sandboxWebhook({ type: "payment.succeeded", orderId, amountMinor: overrides.amountMinor ?? order?.totalMinor ?? 0, currency: order?.currency ?? "PKR", id: overrides.id }, deps.env);
  return handleWebhook("sandbox", rawBody, headers, deps);
}

describe("PAY payments and entitlements", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-11-24T09:00:00Z");
    const names = ["users", "products", "prices", "coupons", "orders", "paymentEvents", "entitlements", "invoices", "counters", "refunds", "guardianLinks", "auditLog", "rateLimits", "notifications", "notificationDeliveries", "configSettings"];
    for (const name of names) await mongoose.connection.collection(name).deleteMany({});
    superAdmin = await makeUser("super_admin");
  });

  it("PAY-01 acceptance: a tampered price is ignored; the order uses the server price", async () => {
    const student = await makeUser("student");
    const id = await product();
    const result = expectOk(await checkout(student, id, { price: 1, amount: 1 }));
    const order = await OrderModel.findById(result.orderId).lean();
    expect(order).toMatchObject({ totalMinor: 500_000, currency: "PKR", status: "pending" });
    expect(result.redirectUrl).toBe(`/payments/sandbox/${result.orderId}`);
  });

  it("the same idempotency key returns the same order", async () => {
    const student = await makeUser("student");
    const id = await product();
    const key = crypto.randomUUID();
    const first = expectOk(await runAs(startCheckoutDefinition, { productId: id, idempotencyKey: key }, student, deps));
    const second = expectOk(await runAs(startCheckoutDefinition, { productId: id, idempotencyKey: key }, student, deps));
    expect(second.orderId).toBe(first.orderId);
    expect(await OrderModel.countDocuments()).toBe(1);
  });

  it("PAY-02 acceptance: unsigned webhook 401; a replay fulfils once; a lower amount is flagged with no entitlement", async () => {
    const student = await makeUser("student");
    const id = await product();
    const { orderId } = expectOk(await checkout(student, id));

    const unsigned = await handleWebhook("sandbox", JSON.stringify({ id: "x", type: "payment.succeeded", orderId, amountMinor: 500_000, currency: "PKR", ref: null }), new Headers(), deps).catch((error: unknown) => error);
    expect(unsigned).toBeInstanceOf(AppError);
    expect((unsigned as AppError).status).toBe(401);

    expect((await pay(orderId, { id: "evt_1" })).outcome).toBe("paid");
    expect((await pay(orderId, { id: "evt_1" })).outcome).toBe("duplicate");
    expect((await pay(orderId, { id: "evt_2" })).outcome).toBe("already_paid");
    expect(await EntitlementModel.countDocuments({ userId: student.id })).toBe(1);
    expect(await InvoiceModel.countDocuments({ orderId })).toBe(1);

    const { orderId: second } = expectOk(await checkout(student, id));
    expect((await pay(second, { amountMinor: 100 })).outcome).toBe("flagged");
    expect(await OrderModel.findById(second).lean()).toMatchObject({ status: "flagged" });
    expect(await EntitlementModel.countDocuments({ sourceOrderId: second })).toBe(0);
  });

  it("a failed payment releases the coupon hold; a later success still works (out-of-order safe)", async () => {
    const student = await makeUser("student");
    const id = await product();
    expectOk(await runAs(createCouponDefinition, { code: "save10", kind: "percent", value: "10", currency: null, productIds: [], minOrder: "", startsAt: null, endsAt: null, maxUses: 5, maxUsesPerUser: null, firstPurchaseOnly: false }, superAdmin, deps));
    const { orderId } = expectOk(await checkout(student, id, { couponCode: "SAVE10" }));
    expect((await CouponModel.findOne({ code: "SAVE10" }).lean())?.holds).toBe(1);
    expectOk(await runAs(sandboxPayDefinition, { orderId, outcome: "failed" }, student, deps));
    expect(await OrderModel.findById(orderId).lean()).toMatchObject({ status: "failed", totalMinor: 450_000 });
    expect((await CouponModel.findOne({ code: "SAVE10" }).lean())?.holds).toBe(0);
  });

  it("PAY-04 acceptance: 1 use left, 10 parallel checkouts: only one gets the discount; an expired code is rejected", async () => {
    const id = await product();
    expectOk(await runAs(createCouponDefinition, { code: "LAST1", kind: "fixed", value: "1000", currency: "PKR", productIds: [], minOrder: "", startsAt: null, endsAt: null, maxUses: 1, maxUsesPerUser: null, firstPurchaseOnly: false }, superAdmin, deps));
    const students = await Promise.all(Array.from({ length: 10 }, () => makeUser("student")));
    const results = await Promise.all(students.map((student) => checkout(student, id, { couponCode: "last1" })));
    const winners = results.filter((result) => result.ok);
    expect(winners).toHaveLength(1);
    expect(results.filter((result) => !result.ok).every((result) => !result.ok && /used up/.test(result.message))).toBe(true);
    const order = await OrderModel.findById(expectOk(winners[0]!).orderId).lean();
    expect(order?.discountMinor).toBe(100_000);
    await pay(order!._id);
    expect(await CouponModel.findOne({ code: "LAST1" }).lean()).toMatchObject({ uses: 1, holds: 0 });

    expectOk(await runAs(createCouponDefinition, { code: "OLD", kind: "percent", value: "50", currency: null, productIds: [], minOrder: "", startsAt: null, endsAt: "2026-11-01T00:00:00+05:00", maxUses: null, maxUsesPerUser: null, firstPurchaseOnly: false }, superAdmin, deps));
    const expired = await checkout(await makeUser("student"), id, { couponCode: "OLD" });
    expect(expired).toMatchObject({ ok: false, status: 400 });
  });

  it("a 100% coupon fulfils without a gateway", async () => {
    const student = await makeUser("student");
    const id = await product();
    expectOk(await runAs(createCouponDefinition, { code: "FREE", kind: "percent", value: "100", currency: null, productIds: [], minOrder: "", startsAt: null, endsAt: null, maxUses: null, maxUsesPerUser: 1, firstPurchaseOnly: false }, superAdmin, deps));
    const result = expectOk(await checkout(student, id, { couponCode: "FREE" }));
    expect(result).toMatchObject({ status: "paid", redirectUrl: null });
    expect(await hasEntitlement(student.id, "mock_premium", time.clock.now())).toBe(true);
    expect(await checkout(student, id, { couponCode: "FREE" })).toMatchObject({ ok: false });
  });

  describe("B18 / QA #7: per-person coupon limits hold when checkouts arrive at the same moment", () => {
    const coupon = (code: string, extra: Record<string, unknown>) =>
      runAs(createCouponDefinition, { code, kind: "percent", value: "100", currency: null, productIds: [], minOrder: "", startsAt: null, endsAt: null, maxUses: null, maxUsesPerUser: null, firstPurchaseOnly: false, ...extra }, superAdmin, deps);

    it("a once-per-person 100% code used in 5 checkouts at once makes exactly 1 order", async () => {
      const student = await makeUser("student");
      const id = await product();
      expectOk(await coupon("ONCE", { maxUsesPerUser: 1 }));
      const results = await Promise.all(Array.from({ length: 5 }, () => checkout(student, id, { couponCode: "ONCE" })));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      for (const result of results.filter((r) => !r.ok)) expect(result).toMatchObject({ ok: false, message: "You've already used this code." });
      expect(await OrderModel.countDocuments({ payerId: student.id, couponCode: "ONCE" })).toBe(1);
    });

    it("a twice-per-person code used in 5 checkouts at once makes exactly 2 orders", async () => {
      const student = await makeUser("student");
      const id = await product();
      expectOk(await coupon("TWICE", { maxUsesPerUser: 2 }));
      const results = await Promise.all(Array.from({ length: 5 }, () => checkout(student, id, { couponCode: "TWICE" })));
      expect(results.filter((result) => result.ok)).toHaveLength(2);
      expect(await OrderModel.countDocuments({ payerId: student.id, couponCode: "TWICE" })).toBe(2);
    });

    it("a first-purchase 100% code used in 5 checkouts at once makes exactly 1 order", async () => {
      const student = await makeUser("student");
      const id = await product();
      expectOk(await coupon("FIRST", { firstPurchaseOnly: true }));
      const results = await Promise.all(Array.from({ length: 5 }, () => checkout(student, id, { couponCode: "FIRST" })));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(await OrderModel.countDocuments({ payerId: student.id, couponCode: "FIRST", status: "paid" })).toBe(1);
    });

    it("different students aren't held up by each other", async () => {
      const id = await product();
      expectOk(await coupon("EACH", { maxUsesPerUser: 1 }));
      const students = await Promise.all(Array.from({ length: 4 }, () => makeUser("student")));
      const results = await Promise.all(students.map((student) => checkout(student, id, { couponCode: "EACH" })));
      expect(results.every((result) => result.ok)).toBe(true);
    });
  });

  it("PAY-05 acceptance: deleting the entitlement makes the premium check answer 402", async () => {
    const student = await makeUser("student");
    const { orderId } = expectOk(await checkout(student, await product()));
    await pay(orderId);
    await requireEntitlement(student.id, "mock_premium", time.clock.now());
    await EntitlementModel.deleteMany({ userId: student.id });
    const error = await requireEntitlement(student.id, "mock_premium", time.clock.now()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(402);
    expect((error as AppError).code).toBe("ENTITLEMENT_REQUIRED");
  });

  it("counted credits can't be used twice in parallel", async () => {
    const student = await makeUser("student");
    const id = await product({ type: "package", grants: [{ featureKey: "mentor_session", quantity: 2, validityDays: 180 }] });
    await pay(expectOk(await checkout(student, id)).orderId);
    const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => consumeEntitlement(student.id, "mentor_session", time.clock.now())));
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(2);
  });

  it("PAY-06 acceptance: Admin above the limit gets 403; a refund revokes access, issues a credit note and is audited", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const id = await product({}, [["PKR", "30000"]]);
    const { orderId } = expectOk(await checkout(student, id));
    await pay(orderId);

    const tooMuch = await runAs(refundOrderDefinition, { orderId, amount: "30000", reason: "Customer asked", revokeAccess: true }, admin, deps);
    expect(tooMuch).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(refundOrderDefinition, { orderId, amount: "100", reason: "Customer asked", revokeAccess: true }, student, deps)).toMatchObject({ ok: false, status: 403 });

    expectOk(await runAs(refundOrderDefinition, { orderId, amount: "20000", reason: "Part refund", revokeAccess: false }, admin, deps));
    expect(await OrderModel.findById(orderId).lean()).toMatchObject({ status: "partially_refunded", refundedMinor: 2_000_000 });
    expect(await hasEntitlement(student.id, "mock_premium", time.clock.now())).toBe(true);

    expectOk(await runAs(refundOrderDefinition, { orderId, amount: "10000", reason: "Rest of it", revokeAccess: true }, superAdmin, deps));
    expect(await OrderModel.findById(orderId).lean()).toMatchObject({ status: "refunded", refundedMinor: 3_000_000 });
    expect(await hasEntitlement(student.id, "mock_premium", time.clock.now())).toBe(false);
    expect(await runAs(refundOrderDefinition, { orderId, amount: "1", reason: "Again please", revokeAccess: false }, superAdmin, deps)).toMatchObject({ ok: false });
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "payment.refunded", targetId: orderId })).toBe(2);
    expect(await InvoiceModel.countDocuments({ orderId, kind: "credit_note" })).toBe(2);
  });

  it("PAY-07 acceptance: invoice numbers are consecutive with no gaps; the PDF downloads for the buyer only", async () => {
    const student = await makeUser("student");
    const id = await product();
    for (let i = 0; i < 3; i += 1) await pay(expectOk(await checkout(student, id)).orderId);
    const numbers = (await InvoiceModel.find({ kind: "invoice" }).sort({ number: 1 }).lean()).map((invoice) => invoice.number);
    expect(numbers).toEqual(["AA-000001", "AA-000002", "AA-000003"]);

    const invoice = await InvoiceModel.findOne({ number: "AA-000001" }).lean();
    const pdf = expectOk(await runAs(downloadInvoiceDefinition, { id: invoice!._id }, student, deps));
    expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe("%PDF-");
    expect(Buffer.from(pdf.bytes).toString("latin1")).toContain("AA-000001");
    expect(await runAs(downloadInvoiceDefinition, { id: invoice!._id }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(downloadInvoiceDefinition, { id: invoice!._id }, await makeUser("admin"), deps)).toMatchObject({ ok: true });
  });

  it("PAY-08: a subscription lasts its period plus the grace days, renewals extend it, and a reminder goes once", async () => {
    const student = await makeUser("student");
    const id = await product({ type: "subscription", periodDays: 30, grants: [{ featureKey: "mock_premium", quantity: null, validityDays: 30 }] });
    await pay(expectOk(await checkout(student, id)).orderId);
    const start = time.clock.now().getTime();
    time.set(new Date(start + 29 * DAY_MS).toISOString());
    expect((await runPaymentsJob(deps)).reminders).toBe(1);
    expect((await runPaymentsJob(deps)).reminders).toBe(0);
    time.set(new Date(start + 32 * DAY_MS).toISOString());
    expect(await hasEntitlement(student.id, "mock_premium", time.clock.now())).toBe(true);
    time.set(new Date(start + 33 * DAY_MS + 1000).toISOString());
    expect(await hasEntitlement(student.id, "mock_premium", time.clock.now())).toBe(false);
  });

  it("unpaid orders expire and release their coupon hold", async () => {
    const student = await makeUser("student");
    const id = await product();
    expectOk(await runAs(createCouponDefinition, { code: "HOLD", kind: "percent", value: "5", currency: null, productIds: [], minOrder: "", startsAt: null, endsAt: null, maxUses: 1, maxUsesPerUser: null, firstPurchaseOnly: false }, superAdmin, deps));
    const { orderId } = expectOk(await checkout(student, id, { couponCode: "HOLD" }));
    time.advanceMinutes(31);
    expect((await runPaymentsJob(deps)).expired).toBe(1);
    expect(await OrderModel.findById(orderId).lean()).toMatchObject({ status: "cancelled" });
    expect((await CouponModel.findOne({ code: "HOLD" }).lean())?.holds).toBe(0);
    // The code is usable again.
    expectOk(await checkout(await makeUser("student"), id, { couponCode: "HOLD" }));
  });

  it("PAY-09 acceptance: a linked parent buys for a child, who gets the entitlement; an unlinked user can't be chosen", async () => {
    const parent = await makeUser("parent");
    const child = await makeUser("student");
    const stranger = await makeUser("student");
    await GuardianLinkModel.create([
      { _id: crypto.randomUUID(), guardianId: parent.id, studentId: child.id, status: "accepted", consentAt: time.clock.now(), policyVersion: "test", createdAt: time.clock.now(), updatedAt: time.clock.now() },
    ]);
    const id = await product();
    expect(await checkout(parent, id, { beneficiaryId: stranger.id })).toMatchObject({ ok: false, status: 404 });
    const { orderId } = expectOk(await checkout(parent, id, { beneficiaryId: child.id }));
    await pay(orderId);
    expect(await hasEntitlement(child.id, "mock_premium", time.clock.now())).toBe(true);
    expect(await hasEntitlement(parent.id, "mock_premium", time.clock.now())).toBe(false);
  });

  it("only a Super Admin manages products, prices and coupons", async () => {
    const admin = await makeUser("admin");
    const outcome = await runAs(createProductDefinition, { sku: "x-123", name: "Thing", description: "", type: "digital", grants: [{ featureKey: "ai_premium", quantity: null, validityDays: 30 }], periodDays: null }, admin, deps);
    expect(outcome).toMatchObject({ ok: false, status: 403 });
  });
});
