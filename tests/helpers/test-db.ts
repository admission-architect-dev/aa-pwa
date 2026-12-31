import { MongoMemoryReplSet } from "mongodb-memory-server";

import { connectDb, disconnectDb } from "@/lib/db/connect";

/**
 * One node, with MongoDB's own clean-up of expired records (TTL indexes) switched off. That clean-up
 * uses the real date, but tests run on a fixed clock: once the real date passed a test's expiry
 * date, MongoDB deleted its records in the middle of the test (catalogue import, from 21 Dec 2026).
 */
export const TEST_REPL_SET = { count: 1, args: ["--setParameter", "ttlMonitorEnabled=false"] };

/**
 * Starts an in-memory MongoDB replica set (replica set so transactions work,
 * like Atlas) and connects mongoose to it. The first run downloads a MongoDB
 * binary (~800 MB) into a cache; later runs reuse it.
 */
export async function startTestDb(): Promise<{ uri: string; stop: () => Promise<void> }> {
  const replSet = await MongoMemoryReplSet.create({ replSet: TEST_REPL_SET });
  const uri = replSet.getUri("aa_test");
  const mongoose = await connectDb(uri, { autoIndex: true });
  // Wait for every model's collection and indexes to exist before tests write.
  // Otherwise the first transaction can hit MongoDB's "catalog changes, please
  // retry" error while an index build is still running (found 2026-11-20).
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  return {
    uri,
    stop: async () => {
      await disconnectDb();
      await replSet.stop();
    },
  };
}
