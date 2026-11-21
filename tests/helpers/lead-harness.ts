import { createHash } from "node:crypto";

import { vi } from "vitest";
import type { z } from "zod";

import { type GuardDefinition, runGuarded } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import type { EmailMessage } from "@/lib/email/send-email";
import { type CookieJar, createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";

/** Shared setup for the LEAD integration tests: a movable clock, an outbox and a fake Turnstile. */
export const clockState = { now: new Date("2026-11-21T09:00:00Z") };
export const outbox: EmailMessage[] = [];
export const emailControl = { failFor: new Set<string>() };

export function leadDeps(uri: string): ServerDeps {
  return {
    env: {
      appEnv: "test",
      appUrl: "http://localhost:3000",
      trustProxyHops: 0,
      onVercel: false,
      mongodbUri: uri,
      authSecret: null,
      groqApiKey: null,
      turnstileSecretKey: null,
      turnstileSiteKey: null,
      resendApiKey: null,
      emailFrom: null,
      googleClientId: null,
      googleClientSecret: null,
      jobSecret: "test-job-secret-that-is-long-enough-000",
    },
    clock: { now: () => clockState.now },
    email: {
      send: async (message) => {
        if (emailControl.failFor.has(message.to)) throw new Error("provider refused");
        outbox.push(message);
      },
    },
  };
}

export function stubTurnstile(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: string | URL | Request, init?: RequestInit) =>
      Response.json({ success: new URLSearchParams(String(init?.body)).get("response") === "ok-token" }),
    ),
  );
}

let counter = 0;

/** Runs a definition through the shared access check, then its deferred work. */
export async function call<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
  input: unknown,
  deps: ServerDeps,
  options: { ip?: string; headers?: Record<string, string>; prepare?: () => Promise<void>; cookies?: CookieJar } = {},
) {
  counter += 1;
  const tasks: (() => Promise<void>)[] = [];
  const outcome = await runGuarded(
    definition,
    input,
    {
      headers: new Headers({ "user-agent": "vitest", ...options.headers }),
      meta: {
        requestId: `lead-test-${counter}`,
        ip: options.ip ?? `203.0.113.${counter % 250}`,
        userAgent: "vitest",
        country: null,
      },
      prepare: options.prepare ?? (() => prepareDatabase(deps)),
      cookies: options.cookies ?? createMemoryCookieJar(),
      defer: (task) => tasks.push(task),
    },
    deps,
  );
  for (const task of tasks) await task();
  return outcome;
}

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
