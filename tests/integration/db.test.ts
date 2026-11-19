import { Schema } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { BASE_SCHEMA_OPTIONS, ID_FIELD } from "@/lib/db/base-schema";
import { defineModel, op, withTransaction } from "@/lib/db/connect";

import { startTestDb } from "../helpers/test-db";

type Sample = { _id: string; owner: string; score: number };
const SampleModel = defineModel<Sample>(
  "DbTestSample",
  new Schema<Sample>(
    { _id: ID_FIELD, owner: { type: String, required: true }, score: { type: Number, required: true } },
    { ...BASE_SCHEMA_OPTIONS, collection: "db_test_samples" },
  ),
);

describe("MongoDB connection rules (SRD 2.4)", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;

  beforeAll(async () => {
    db = await startTestDb();
  }, 300_000);
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    await SampleModel.deleteMany({});
    await SampleModel.create([
      { owner: "alice", score: 1 },
      { owner: "bob", score: 5 },
    ]);
  });

  it("uses UUIDv7 string ids, never ObjectIds", async () => {
    const doc = await SampleModel.findOne({ owner: "alice" }).lean();
    expect(doc?._id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("neutralises an operator object that sneaks into a filter (NoSQL injection)", async () => {
    // Simulates a request value that skipped validation: typed as a string, really an operator.
    const untrusted: string = JSON.parse('{ "$ne": "nobody" }');
    await expect(SampleModel.find({ owner: untrusted }).lean()).rejects.toThrow(/Cast to string failed/);
  });

  it("drops filter fields that aren't in the schema (strictQuery)", async () => {
    const all = await SampleModel.find(JSON.parse('{ "isAdmin": true }')).lean();
    expect(all).toHaveLength(2);
  });

  it("lets our own operators through when marked with op()", async () => {
    expect(await SampleModel.countDocuments({ score: op({ $gte: 3 }) })).toBe(1);
  });

  it("rolls back every write in a failed transaction", async () => {
    await expect(
      withTransaction(async (session) => {
        await SampleModel.create([{ owner: "carol", score: 9 }], { session });
        throw new Error("payment failed");
      }),
    ).rejects.toThrow("payment failed");
    expect(await SampleModel.countDocuments({ owner: "carol" })).toBe(0);
  });
});
