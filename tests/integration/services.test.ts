import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sandboxWebhook } from "@/features/payments/server/gateways";
import { OrderModel } from "@/features/payments/server/payment.model";
import { handleWebhook } from "@/features/payments/server/webhook";
import {
  acceptQuoteDefinition,
  addMessageDefinition,
  getOwnRequest,
  quoteRequestDefinition,
  saveServiceTypeDefinition,
  setRequestStatusDefinition,
  submitRequestDefinition,
} from "@/features/service-requests/server/services";
import { VISA_DISCLAIMER } from "@/features/service-requests/service-types";
import { clearSettingsCache } from "@/features/settings/server/settings";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

const transfer = { airport: "LHR", flight: "EK001", arrivalDate: "2026-12-20", arrivalTime: "14:30", passengers: 2, luggage: 3, address: "1 University Road, London" };

describe("SVC service requests", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("SVC-01 acceptance: flight ABCDE and a past date are rejected; a valid transfer is accepted", async () => {
    const student = await makeUser("student");
    expect(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: { ...transfer, flight: "ABCDE" } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: { ...transfer, arrivalDate: "2026-11-30" } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: { ...transfer, airport: "JFK" } }, student, deps)).toMatchObject({ ok: false });
    expect(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: { ...transfer, passengers: 11 } }, student, deps)).toMatchObject({ ok: false });
    expect(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: { ...transfer, sneaky: "x" } }, student, deps)).toMatchObject({ ok: false });
    const { requestId } = expectOk(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: transfer }, student, deps));
    expect((await getOwnRequest(student, requestId, time.clock.now()))?.data).toMatchObject({ flight: "EK001", passengers: 2 });
  });

  it("SVC-02 acceptance: a quote accepted after 73 hours gets 409; in time it creates an order at the quoted price, and payment moves the request on", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const { requestId } = expectOk(await runAs(submitRequestDefinition, { typeKey: "airport-transfer", data: transfer }, student, deps));
    expect(await runAs(quoteRequestDefinition, { requestId, amount: "45", currency: "GBP", note: "" }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(quoteRequestDefinition, { requestId, amount: "45", currency: "GBP", note: "Car for 2" }, admin, deps));
    time.advanceMinutes(73 * 60);
    expect(await runAs(acceptQuoteDefinition, { requestId }, student, deps)).toMatchObject({ ok: false, status: 409, code: "QUOTE_EXPIRED" });

    expectOk(await runAs(quoteRequestDefinition, { requestId, amount: "50", currency: "GBP", note: "New quote" }, admin, deps));
    const { orderId } = expectOk(await runAs(acceptQuoteDefinition, { requestId }, student, deps));
    const order = await OrderModel.findById(orderId).lean();
    expect(order).toMatchObject({ totalMinor: 5000, currency: "GBP", productName: "Airport transfer" });
    // The quote can't change after acceptance.
    expect(await runAs(quoteRequestDefinition, { requestId, amount: "1", currency: "GBP", note: "" }, admin, deps)).toMatchObject({ ok: false, status: 409 });

    const { rawBody, headers } = sandboxWebhook({ type: "payment.succeeded", orderId, amountMinor: 5000, currency: "GBP" }, deps.env);
    expect((await handleWebhook("sandbox", rawBody, headers, deps)).outcome).toBe("paid");
    expect((await getOwnRequest(student, requestId, time.clock.now()))?.status).toBe("paid");
    expectOk(await runAs(setRequestStatusDefinition, { requestId, status: "in_progress" }, admin, deps));
    expectOk(await runAs(setRequestStatusDefinition, { requestId, status: "completed" }, admin, deps));
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: student.id, type: "service.updated" })).toBeGreaterThanOrEqual(5);
  });

  it("SVC-03: staff replies on visa help carry the disclaimer", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const { requestId } = expectOk(await runAs(submitRequestDefinition, { typeKey: "visa-review", data: { country: "UK", applyBy: "2027-01-10" } }, student, deps));
    expectOk(await runAs(addMessageDefinition, { requestId, text: "Your bank statements look complete." }, admin, deps));
    expectOk(await runAs(addMessageDefinition, { requestId, text: "Thanks!" }, student, deps));
    const view = await getOwnRequest(student, requestId, time.clock.now());
    expect(view?.messages[0]?.text).toContain(VISA_DISCLAIMER);
    expect(view?.messages[1]?.text).toBe("Thanks!");
    expect(await runAs(addMessageDefinition, { requestId, text: "hi" }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("SVC-04 acceptance: an Admin adds a new type and submissions are validated against it", async () => {
    const admin = await makeUser("admin");
    const student = await makeUser("student");
    expectOk(
      await runAs(
        saveServiceTypeDefinition,
        { key: "sim-card", title: "UK SIM card", description: "", chargeable: false, visa: false, active: true, fields: [{ name: "network", label: "Network", kind: "select", required: true, options: ["EE", "Vodafone"], min: null, max: null, maxLength: null }] },
        admin,
        deps,
      ),
    );
    expect(await runAs(submitRequestDefinition, { typeKey: "sim-card", data: { network: "Three" } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    const { requestId } = expectOk(await runAs(submitRequestDefinition, { typeKey: "sim-card", data: { network: "EE" } }, student, deps));
    // Free types go straight to work.
    expectOk(await runAs(setRequestStatusDefinition, { requestId, status: "in_progress" }, admin, deps));
  });
});
