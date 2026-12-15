import "server-only";

import { type AppEnvConfig, getEnv } from "@/config/env";
import type { AiGateway } from "@/lib/ai/gateway";
import type { SpeechService } from "@/lib/ai/speech";
import { connectDb } from "@/lib/db/connect";
import { type EmailSender, emailSenderFor } from "@/lib/email/send-email";
import { type Clock, systemClock } from "@/lib/time/clock";
import type { DailyClient } from "@/lib/video/daily";

/**
 * What server code needs from the outside world, passed in explicitly so
 * tests can swap the clock and settings. Features add their own providers
 * here (email, CAPTCHA, AI gateway) as they are built.
 */
export type ServerDeps = {
  env: AppEnvConfig;
  clock: Clock;
  email: EmailSender;
  /** Only tests set this. Features call aiGatewayFor(deps). */
  ai?: AiGateway;
  /** Only tests set this. Features call speechFor(deps). */
  speech?: SpeechService;
  /** Only tests set this. Features call dailyFor(deps). */
  daily?: DailyClient;
};

let cached: ServerDeps | null = null;

export function getServerDeps(): ServerDeps {
  if (!cached) {
    const env = getEnv();
    cached = { env, clock: systemClock, email: emailSenderFor(env) };
  }
  return cached;
}

/** Opens (or reuses) the database connection. Throws if MONGODB_URI isn't set. */
export async function ensureDb(deps: ServerDeps): Promise<void> {
  if (!deps.env.mongodbUri) throw new Error("MONGODB_URI is not set");
  await connectDb(deps.env.mongodbUri, { autoIndex: deps.env.appEnv !== "production", dbName: deps.env.mongodbDb });
}
