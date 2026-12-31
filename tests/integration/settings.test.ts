import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { clearSettingsCache, getSetting, getSettings, resetSettingDefinition, updateSettingDefinition } from "@/features/settings/server/settings";
import { SETTINGS, SETTING_KEYS } from "@/features/settings/settings.registry";

import { FEE_CURRENCIES } from "@/features/university-finder/constants/university.constants";
import { ratesAndWeights } from "@/features/university-finder/server/universities";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock();
let deps: ReturnType<typeof testDeps>["deps"];

describe("SRD 7 business settings", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    for (const name of ["users", "configSettings", "auditLog"]) await mongoose.connection.collection(name).deleteMany({});
  });

  it("every default passes its own rule", () => {
    for (const key of SETTING_KEYS) expect(SETTINGS[key].schema.safeParse(SETTINGS[key].default).success, key).toBe(true);
  });

  it("uses the SRD defaults until someone changes them", async () => {
    expect(await getSetting("booking.freeCancelHours")).toBe(24);
    expect(await getSetting("payments.currencies")).toEqual(["PKR", "USD"]);
  });

  it("every tuition currency has a rate in rupees, and an edited rate is used", async () => {
    const { rates } = await ratesAndWeights();
    expect(Object.keys(rates).sort()).toEqual([...FEE_CURRENCIES].sort());
    for (const currency of FEE_CURRENCIES) expect(rates[currency], currency).toBeGreaterThan(0);
    expect(rates).toMatchObject({ NZD: 148, MYR: 66, TRY: 5.36 });
    const superAdmin = await makeUser("super_admin");
    for (const [key, value] of [["fx.pkrPerNzd", "150"], ["fx.pkrPerMyr", "70"], ["fx.pkrPer100Try", "525"]]) expectOk(await runAs(updateSettingDefinition, { key, value }, superAdmin, deps));
    expect((await ratesAndWeights()).rates).toMatchObject({ NZD: 150, MYR: 70, TRY: 5.25 });
    expect(await runAs(updateSettingDefinition, { key: "fx.pkrPerNzd", value: 0 }, superAdmin, deps)).toMatchObject({ ok: false, status: 400 });
  });

  it("only a Super Admin can change a setting; it is validated and audited", async () => {
    const admin = await makeUser("admin");
    const superAdmin = await makeUser("super_admin");
    expect(await runAs(updateSettingDefinition, { key: "booking.freeCancelHours", value: 12 }, admin, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(updateSettingDefinition, { key: "booking.freeCancelHours", value: 999 }, superAdmin, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(updateSettingDefinition, { key: "nope", value: 1 }, superAdmin, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(updateSettingDefinition, { key: "payments.currencies", value: ["EUR"] }, superAdmin, deps)).toMatchObject({ ok: false });

    expectOk(await runAs(updateSettingDefinition, { key: "booking.freeCancelHours", value: "12" }, superAdmin, deps));
    expect(await getSetting("booking.freeCancelHours")).toBe(12);
    const audit = await mongoose.connection.collection("auditLog").findOne({ action: "settings.updated" });
    expect(audit).toMatchObject({ targetId: "booking.freeCancelHours", before: { value: 24 }, after: { value: 12 } });

    expectOk(await runAs(resetSettingDefinition, { key: "booking.freeCancelHours" }, superAdmin, deps));
    expect(await getSetting("booking.freeCancelHours")).toBe(24);
  });

  it("falls back to the default when a stored value is invalid", async () => {
    await mongoose.connection.collection("configSettings").insertOne({ _id: "booking.maxReschedules" as never, value: "lots", updatedBy: "x", updatedAt: new Date() });
    expect((await getSettings())["booking.maxReschedules"]).toBe(2);
  });
});
