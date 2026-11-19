import { MongoMemoryReplSet } from "mongodb-memory-server";

import { connectDb, disconnectDb } from "@/lib/db/connect";

/**
 * Starts an in-memory MongoDB replica set (replica set so transactions work,
 * like Atlas) and connects mongoose to it. The first run downloads a MongoDB
 * binary (~800 MB) into a cache; later runs reuse it.
 */
export async function startTestDb(): Promise<{ uri: string; stop: () => Promise<void> }> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const uri = replSet.getUri("aa_test");
  await connectDb(uri, { autoIndex: true });
  return {
    uri,
    stop: async () => {
      await disconnectDb();
      await replSet.stop();
    },
  };
}
