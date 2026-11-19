import "server-only";

import { type AppEnvConfig, getEnv } from "@/config/env";
import { connectDb } from "@/lib/db/connect";
import { type Clock, systemClock } from "@/lib/time/clock";

/**
 * What server code needs from the outside world, passed in explicitly so
 * tests can swap the clock and settings. Features add their own providers
 * here (email, CAPTCHA, AI gateway) as they are built.
 */
export type ServerDeps = {
  env: AppEnvConfig;
  clock: Clock;
};

let cached: ServerDeps | null = null;

export function getServerDeps(): ServerDeps {
  cached ??= { env: getEnv(), clock: systemClock };
  return cached;
}

/** Opens (or reuses) the database connection. Throws if MONGODB_URI isn't set. */
export async function ensureDb(deps: ServerDeps): Promise<void> {
  if (!deps.env.mongodbUri) throw new Error("MONGODB_URI is not set");
  await connectDb(deps.env.mongodbUri, { autoIndex: deps.env.appEnv !== "production" });
}
