import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getAuth } from "@/lib/auth/auth";
import { connectDb, disconnectDb } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";

import { TEST_REPL_SET } from "../helpers/test-db";

// R109 follow-up (2026-12-02): with MONGODB_DB set and a link that names no
// database, the app used the named database but sign-in still wrote to
// MongoDB's default "test", so narrowing the database user broke every login.
describe("sign-in uses the same database as the rest of the app", () => {
  let replSet: MongoMemoryReplSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: TEST_REPL_SET });
    // A link without a database name, like production's.
    await connectDb(replSet.getUri(), { autoIndex: false, dbName: "aa_named" });
  }, 300_000);
  afterAll(async () => {
    await disconnectDb();
    await replSet.stop();
  });

  it("writes auth records to MONGODB_DB, never to \"test\"", async () => {
    const deps = {
      env: { appEnv: "test", appUrl: "http://localhost:3000", trustProxyHops: 0, geoHost: null, mongodbUri: replSet.getUri(), mongodbDb: "aa_named", authSecret: null, groqApiKey: null, turnstileSecretKey: null, turnstileSiteKey: null, resendApiKey: null, emailFrom: null, jobSecret: null, googleClientId: null, googleClientSecret: null },
      clock: { now: () => new Date("2026-12-02T09:00:00Z") },
      email: { send: async () => undefined },
    } satisfies ServerDeps;
    const context = await getAuth(deps).$context;
    await context.adapter.create({ model: "verification", data: { identifier: "probe", value: "probe", expiresAt: new Date("2026-12-03T00:00:00Z") } });

    const client = mongoose.connection.getClient();
    expect(mongoose.connection.db?.databaseName).toBe("aa_named");
    expect(await client.db("aa_named").collection("verifications").countDocuments()).toBe(1);
    expect(await client.db("test").collection("verifications").countDocuments()).toBe(0);
  });
});
