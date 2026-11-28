import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { AppEnvConfig } from "@/config/env";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { appSecretFor } from "@/lib/auth/auth";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit, peekRateLimit, type RateLimitRule, refundRateLimit } from "@/lib/rate-limit/rate-limit";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import {
  ASSISTANT_DEVICE_COOKIE,
  ASSISTANT_DEVICE_DAYS,
  BURST_MESSAGES_PER_MINUTE,
  DEFAULT_DAILY_MESSAGE_CAP,
  GUEST_MESSAGES_PER_DAY,
  IP_MESSAGES_PER_DAY,
  IP_MODEL_CALLS_PER_HOUR,
  STUDENT_MESSAGES_PER_DAY,
} from "../constants/assistant.constants";
import { askAssistantSchema } from "../schemas/assistant.schema";
import { answerQuestion, type AssistantReply } from "./assistant-answer";
import { recordTurn } from "@/features/support/server/support";

import { retrieveChunks } from "./kb-retrieve";

const DEVICE_PURPOSE = "assistant-device:v1:";

function deviceSignature(id: string, env: Pick<AppEnvConfig, "authSecret" | "appEnv">): string {
  return createHmac("sha256", appSecretFor(env)).update(`${DEVICE_PURPOSE}${id}`).digest("base64url");
}

/** The signed device ID, or null if it's missing or forged. */
function readDevice(ctx: GuardContext): string | null {
  const [id, given, extra] = (ctx.cookies.get(ASSISTANT_DEVICE_COOKIE) ?? "").split(".");
  if (!id || !given || extra !== undefined || !z.uuid().safeParse(id).success) return null;
  const expected = Buffer.from(deviceSignature(id, ctx.deps.env));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? id : null;
}

/** A guest proves they're human once per device (KB-05). */
async function guestDevice(token: string | undefined, ctx: GuardContext): Promise<string> {
  const existing = readDevice(ctx);
  if (existing) return existing;
  if (!(await verifyTurnstile(token, { secret: ctx.deps.env.turnstileSecretKey, ip: ctx.meta.ip }))) {
    const message = "Complete the security check to continue.";
    throw new AppError("VALIDATION_FAILED", message, [{ field: "turnstileToken", code: "captcha_failed", message }]);
  }
  const id = randomUUID();
  const secure = ctx.deps.env.appEnv === "staging" || ctx.deps.env.appEnv === "production";
  ctx.cookies.set(ASSISTANT_DEVICE_COOKIE, `${id}.${deviceSignature(id, ctx.deps.env)}`, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: (ASSISTANT_DEVICE_DAYS * DAY_MS) / 1000,
  });
  return id;
}

export type AssistantResponse = AssistantReply & { remaining: number; conversationId: string | null };

/** KB-05: limits are per device or account, so a room on one IP isn't blocked together. */
export const askAssistantDefinition = {
  name: "assistant.ask",
  access: { kind: "public" },
  input: askAssistantSchema,
  rateLimit: { limit: IP_MESSAGES_PER_DAY, windowMs: DAY_MS },
  handler: async (input, ctx) => {
    const { clock } = ctx.deps;
    const bucket = ctx.user ? "assistant.account" : "assistant.device";
    const subject = ctx.user?.id ?? (await guestDevice(input.turnstileToken, ctx));
    const rule: RateLimitRule = { limit: ctx.user ? STUDENT_MESSAGES_PER_DAY : GUEST_MESSAGES_PER_DAY, windowMs: DAY_MS };
    const limitReached = () =>
      new AppError(
        "DAILY_LIMIT_REACHED",
        ctx.user
          ? "You've used today's questions. Come back tomorrow, or talk to a counsellor."
          : "You've used today's free questions. Create a free account to ask more.",
      );

    const burst = await hitRateLimit("assistant.burst", subject, { limit: BURST_MESSAGES_PER_MINUTE, windowMs: MINUTE_MS }, clock);
    if (!burst.allowed) throw new AppError("RATE_LIMITED", "You're asking quickly. Wait a moment and try again.");
    if ((await peekRateLimit(bucket, subject, rule, clock)) >= rule.limit) throw limitReached();

    const cap = ctx.deps.env.aiDailyMessageCap ?? DEFAULT_DAILY_MESSAGE_CAP;
    let charged = false;
    const allowModelCall = async (attempt: number) => {
      // A message is charged once, and only when the model will actually be asked.
      if (attempt === 0) {
        if (!(await hitRateLimit(bucket, subject, rule, clock)).allowed) {
          await refundRateLimit(bucket, subject, rule, clock);
          throw limitReached();
        }
        charged = true;
      }
      if (!(await hitRateLimit("assistant.ip-model", ctx.meta.ip, { limit: IP_MODEL_CALLS_PER_HOUR, windowMs: HOUR_MS }, clock)).allowed) return false;
      return (await hitRateLimit("assistant.site", "all", { limit: cap, windowMs: DAY_MS }, clock)).allowed;
    };

    const reply = await answerQuestion({ message: input.message, earlierQuestions: input.earlierQuestions, requestId: ctx.meta.requestId }, ctx.deps, retrieveChunks, allowModelCall);
    // A question the service couldn't answer doesn't use up the student's allowance.
    if (charged && reply.status === "unavailable") await refundRateLimit(bucket, subject, rule, clock).catch(() => undefined);
    // Best effort: a counter hiccup must not throw away an answer already paid for.
    const used = await peekRateLimit(bucket, subject, rule, clock).catch(() => rule.limit);
    // KB-06: signed-in users' chats are saved (encrypted); guests' never are.
    const conversationId = ctx.user && input.save ? await recordTurn(ctx.user.id, input.conversationId, input.message, reply, ctx.deps.env, clock.now()).catch(() => input.conversationId ?? null) : null;
    return { ...reply, remaining: Math.max(0, rule.limit - used), conversationId };
  },
} satisfies GuardDefinition<typeof askAssistantSchema, AssistantResponse>;
