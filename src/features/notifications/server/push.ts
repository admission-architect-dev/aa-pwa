import "server-only";

import { createHash } from "node:crypto";

import type { ClientSession } from "mongoose";
import { Schema } from "mongoose";
import { z } from "zod";

import { ProfileModel } from "@/features/profiles/server/profile.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel, op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { isPushEndpoint, sendPush, type VapidKeys } from "@/lib/push/web-push";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";
import { localToUtc, toLocalParts } from "@/lib/time/zoned";

// ─── Models ────────────────────────────────────────────────────────────────

/** NOTIF-02: one browser or phone (_id = hash of its endpoint). */
export type PushSubscriptionRecord = { _id: string; userId: string; endpoint: string; p256dh: string; auth: string; userAgent: string; createdAt: Date; lastUsedAt: Date | null };

const subscriptionSchema = new Schema<PushSubscriptionRecord>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true },
    endpoint: { type: String, required: true },
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
    userAgent: { type: String, default: "" },
    createdAt: { type: Date, required: true },
    lastUsedAt: { type: Date, default: null },
  },
  { collection: "pushSubscriptions", versionKey: false, strict: true },
);
subscriptionSchema.index({ userId: 1 });

export const PushSubscriptionModel = defineModel<PushSubscriptionRecord>("PushSubscription", subscriptionSchema);

/** A push waiting to go (NOTIF-05: `notBefore` is after quiet hours for non-urgent ones). */
export type PushQueueRecord = { _id: string; userId: string; title: string; body: string; href: string | null; urgent: boolean; notBefore: Date; status: "pending" | "sent" | "dead"; attempts: number; createdAt: Date };

const queueSchema = new Schema<PushQueueRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    href: { type: String, default: null },
    urgent: { type: Boolean, default: false },
    notBefore: { type: Date, required: true },
    status: { type: String, required: true, enum: ["pending", "sent", "dead"] },
    attempts: { type: Number, default: 0 },
    createdAt: { type: Date, required: true },
  },
  { collection: "pushQueue", versionKey: false, strict: true },
);
queueSchema.index({ status: 1, notBefore: 1 });
// Sent and dead pushes are kept a week for troubleshooting, then expire.
queueSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600, partialFilterExpression: { status: { $in: ["sent", "dead"] } } });

export const PushQueueModel = defineModel<PushQueueRecord>("PushQueue", queueSchema);

// ─── Which notifications are pushed ────────────────────────────────────────

/** Time-sensitive types go to phones too. Urgent ones ignore quiet hours. */
export const PUSH_TYPES: Record<string, { urgent: boolean }> = {
  "booking.reminder": { urgent: true },
  "booking.cancelled": { urgent: true },
  "booking.confirmed": { urgent: false },
  "booking.rescheduled": { urgent: false },
  "application.deadline": { urgent: false },
  "internship.offer": { urgent: false },
  "support.replied": { urgent: false },
  "mock.result_ready": { urgent: false },
  "speaking.result_ready": { urgent: false },
  "service.updated": { urgent: false },
  "certificate.issued": { urgent: false },
  "uni.shortlist_updated": { urgent: false },
};

export const QUIET_START = 22;
export const QUIET_END = 8;

/** NOTIF-05: 22:00–08:00 in the person's zone; a non-urgent push waits until 08:00. */
export function afterQuietHours(now: Date, timeZone: string): Date {
  const local = toLocalParts(now, timeZone);
  if (local.hour >= QUIET_END && local.hour < QUIET_START) return now;
  const morningDate = local.hour >= QUIET_START ? new Date(Date.UTC(local.year, local.month - 1, local.day + 1)).toISOString().slice(0, 10) : local.date;
  return localToUtc(morningDate, `0${QUIET_END}:00`, timeZone) ?? new Date(now.getTime() + 10 * HOUR_MS);
}

/** Called by notify() for pushable types; skipped when the person has no subscribed device. */
export async function queuePush(userId: string, kind: string, content: { title: string; body: string; href: string | null }, now: Date, session?: ClientSession): Promise<void> {
  const rule = PUSH_TYPES[kind];
  if (!rule) return;
  if (!(await PushSubscriptionModel.exists({ userId }).session(session ?? null))) return;
  const profile = await ProfileModel.findById(userId, { timeZone: 1 }).session(session ?? null).lean();
  const notBefore = rule.urgent ? now : afterQuietHours(now, profile?.timeZone ?? "Asia/Karachi");
  await PushQueueModel.create([{ userId, title: content.title, body: content.body, href: content.href, urgent: rule.urgent, notBefore, status: "pending", attempts: 0, createdAt: now }], { session });
}

// ─── Sending ───────────────────────────────────────────────────────────────

export function vapidKeys(env: ServerDeps["env"]): VapidKeys | null {
  return env.vapidPublicKey && env.vapidPrivateKey ? { publicKey: env.vapidPublicKey, privateKey: env.vapidPrivateKey, subject: env.vapidSubject ?? "mailto:info@theadmissionarchitect.com" } : null;
}

const MAX_ATTEMPTS = 3;

/** Every few minutes (with the notifications job). Gone subscriptions (404/410) are removed (NOTIF-02). */
export async function sendDuePushes(deps: Pick<ServerDeps, "env" | "clock">, fetchImpl?: typeof fetch): Promise<{ pushed: number; removed: number }> {
  const keys = vapidKeys(deps.env);
  if (!keys) return { pushed: 0, removed: 0 };
  const now = deps.clock.now();
  const due = await PushQueueModel.find({ status: "pending", notBefore: op({ $lte: now }) }).sort({ notBefore: 1 }).limit(200).lean<PushQueueRecord[]>();
  let pushed = 0;
  let removed = 0;
  for (const item of due) {
    const claimed = await PushQueueModel.updateOne({ _id: item._id, status: "pending", attempts: item.attempts }, { $inc: { attempts: 1 }, $set: { notBefore: new Date(now.getTime() + 5 * MINUTE_MS) } });
    if (claimed.modifiedCount === 0) continue;
    const devices = await PushSubscriptionModel.find({ userId: item.userId }).lean<PushSubscriptionRecord[]>();
    let anySent = false;
    let retry = false;
    for (const device of devices) {
      const outcome = await sendPush(device, { title: item.title, body: item.body, href: item.href }, keys, now, { urgent: item.urgent, fetchImpl });
      if (outcome === "sent") {
        anySent = true;
        await PushSubscriptionModel.updateOne({ _id: device._id }, { $set: { lastUsedAt: now } });
      } else if (outcome === "gone") {
        await PushSubscriptionModel.deleteOne({ _id: device._id });
        removed += 1;
      } else if (outcome === "retry") retry = true;
    }
    const finished = anySent || !retry || item.attempts + 1 >= MAX_ATTEMPTS;
    await PushQueueModel.updateOne({ _id: item._id }, { $set: finished ? { status: anySent ? "sent" : "dead" } : { notBefore: new Date(now.getTime() + (item.attempts + 1) * 10 * MINUTE_MS) } });
    if (anySent) pushed += 1;
  }
  return { pushed, removed };
}

// ─── Subscribe and unsubscribe (NOTIF-02) ──────────────────────────────────

const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

export const subscribeInput = z.object({
  endpoint: z.string().trim().max(1000),
  keys: z.object({ p256dh: z.string().trim().regex(/^[A-Za-z0-9_-]{80,100}$/), auth: z.string().trim().regex(/^[A-Za-z0-9_-]{16,30}$/) }),
  userAgent: z.string().trim().max(300).default(""),
});

export const subscribeDefinition = {
  name: "notifications.push-subscribe",
  access: { kind: "authenticated" },
  input: subscribeInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!isPushEndpoint(input.endpoint)) throw new AppError("VALIDATION_FAILED", "This browser's push service isn't supported.", [{ field: "endpoint", code: "invalid_value", message: "Unsupported push service." }]);
    if ((await PushSubscriptionModel.countDocuments({ userId: user.id })) >= 10) await PushSubscriptionModel.findOneAndDelete({ userId: user.id }, { sort: { createdAt: 1 } });
    await PushSubscriptionModel.updateOne(
      { _id: endpointHash(input.endpoint) },
      { $set: { userId: user.id, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent }, $setOnInsert: { createdAt: ctx.deps.clock.now(), lastUsedAt: null } },
      { upsert: true },
    );
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof subscribeInput, { ok: true }>;

const unsubscribeInput = z.object({ endpoint: z.string().trim().max(1000) });

export const unsubscribeDefinition = {
  name: "notifications.push-unsubscribe",
  access: { kind: "authenticated" },
  input: unsubscribeInput,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    await PushSubscriptionModel.deleteOne({ _id: endpointHash(input.endpoint), userId: user.id });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof unsubscribeInput, { ok: true }>;
