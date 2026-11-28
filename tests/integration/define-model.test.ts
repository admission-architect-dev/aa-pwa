import mongoose, { Schema } from "mongoose";
import { afterAll, describe, expect, it } from "vitest";

import { defineModel } from "@/lib/db/connect";

import { startTestDb } from "../helpers/test-db";

/**
 * R97 (found on staging 2026-11-28): a production server can evaluate a model file
 * more than once (one copy per server chunk). If the second copy deleted the first,
 * the first copy's collection was never told the connection opened, so its writes
 * waited until "buffering timed out after 10000ms" (seen on auditLog inserts).
 */
describe("defineModel", () => {
  let stop: (() => Promise<void>) | null = null;
  afterAll(async () => stop?.());

  it("R97: a model file loaded twice before connecting still works through the first copy", async () => {
    const schema = () => new Schema<{ _id: string; note: string }>({ _id: String, note: String }, { collection: "defineModelTwice" });
    const firstCopy = defineModel("DefineModelTwice", schema());
    defineModel("DefineModelTwice", schema());

    const db = await startTestDb();
    stop = db.stop;

    await expect(firstCopy.create({ _id: "a", note: "first copy" })).resolves.toBeTruthy();
    expect(await mongoose.connection.collection("defineModelTwice").countDocuments()).toBe(1);
  });
});
