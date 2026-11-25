import "server-only";

import type { ClientSession } from "mongoose";
import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { UserModel } from "@/lib/auth/user.model";
import { recordEmailUsage } from "@/lib/guard/spend";
import { op } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";

import {
  NOTIFICATION_TYPES,
  type NotificationData,
  type NotificationType,
  renderEmail,
  renderNotification,
} from "../notification-types";
import { DeliveryModel, NotificationModel, NotificationPreferenceModel } from "./notification.model";
import { queuePush, sendDuePushes } from "./push";

/** NOTIF-03: three retries after the first try, with growing gaps; then dead letter. */
export const RETRY_DELAYS_MS = [1 * MINUTE_MS, 5 * MINUTE_MS, 25 * MINUTE_MS] as const;
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const SEND_LOCK_MS = 5 * MINUTE_MS;
const MAX_PER_RUN = 200;

type NotifyDeps = Pick<ServerDeps, "env" | "clock">;
type SendDeps = Pick<ServerDeps, "clock" | "email">;

export type NotifyResult = { notificationId: string | null; deliveryIds: string[] };

/**
 * Sends one notification to one user (NOTIF-01): stores the in-app copy and
 * queues the email. Optional types skip email when the person switched that
 * category off; transactional ones always go. Pass the transaction session
 * when the cause of the notification is in a transaction, then call
 * `sendQueuedEmails` after it commits (usually from ctx.defer).
 * Accounts that are deactivated or suspended get nothing.
 */
export async function notify<T extends NotificationType>(
  userId: string,
  kind: T,
  data: NotificationData<T>,
  deps: NotifyDeps,
  session?: ClientSession,
): Promise<NotifyResult> {
  const definition = NOTIFICATION_TYPES[kind];
  const content = renderNotification(kind, data);
  const user = await UserModel.findById(userId, { email: 1, name: 1, status: 1 }).session(session ?? null).lean();
  if (!user || user.status === "deactivated" || user.status === "suspended") return { notificationId: null, deliveryIds: [] };
  const now = deps.clock.now();
  const channels: readonly string[] = definition.channels;

  let notificationId: string | null = null;
  if (channels.includes("in_app")) {
    const [created] = await NotificationModel.create(
      [{ userId, type: kind, title: content.title, body: content.body, href: content.href, readAt: null, createdAt: now }],
      { session },
    );
    notificationId = created?._id ?? null;
  }

  // NOTIF-02/05: time-sensitive types also go to subscribed phones and browsers (respecting the category opt-out).
  const pushOptOut = definition.category ? Boolean(await NotificationPreferenceModel.exists({ _id: userId, emailOff: definition.category }).session(session ?? null)) : false;
  if (!pushOptOut) await queuePush(userId, kind, content, now, session);

  const deliveryIds: string[] = [];
  if (channels.includes("email")) {
    const category = definition.category;
    const optedOut = category
      ? Boolean(await NotificationPreferenceModel.exists({ _id: userId, emailOff: category }).session(session ?? null))
      : false;
    if (!optedOut) {
      const email = renderEmail(content, deps.env.appUrl, user.name);
      const [delivery] = await DeliveryModel.create(
        [
          {
            notificationId,
            userId,
            type: kind,
            to: user.email,
            subject: email.subject,
            text: email.text,
            status: "pending",
            attempts: 0,
            nextAttemptAt: now,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );
      if (delivery) deliveryIds.push(delivery._id);
    }
  }
  return { notificationId, deliveryIds };
}

/** Short, safe reason for the admin view: never the provider's full response. */
function failureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return message.replace(/[\r\n]+/g, " ").slice(0, 200);
}

/** Claims and sends one delivery. Returns false when someone else has it or it isn't due. */
async function sendOne(id: string, deps: SendDeps): Promise<boolean> {
  const now = deps.clock.now();
  const claimed = await DeliveryModel.findOneAndUpdate(
    {
      _id: id,
      $or: [
        { status: "pending", nextAttemptAt: op({ $lte: now }) },
        { status: "sending", lockedUntil: op({ $lte: now }) },
      ],
    },
    { $set: { status: "sending", lockedUntil: new Date(now.getTime() + SEND_LOCK_MS), updatedAt: now } },
    { returnDocument: "after" },
  ).lean();
  if (!claimed) return false;
  try {
    await deps.email.send({ to: claimed.to, subject: claimed.subject, text: claimed.text });
    await DeliveryModel.updateOne(
      { _id: id, status: "sending" },
      { $set: { status: "sent", sentAt: deps.clock.now(), lockedUntil: null, lastError: null, updatedAt: deps.clock.now() } },
    );
    // GUARD-12: emails are counted (never blocked).
    await recordEmailUsage("notifications", claimed.userId ?? null, 1, deps.clock.now()).catch(() => undefined);
  } catch (error) {
    const attempts = claimed.attempts + 1;
    const after = deps.clock.now();
    const delay = RETRY_DELAYS_MS[attempts - 1];
    const dead = attempts >= MAX_ATTEMPTS || delay === undefined;
    await DeliveryModel.updateOne(
      { _id: id, status: "sending" },
      {
        $set: {
          status: dead ? "dead" : "pending",
          attempts,
          lockedUntil: null,
          nextAttemptAt: dead ? after : new Date(after.getTime() + delay),
          lastError: failureReason(error),
          updatedAt: after,
        },
      },
    );
    console.error(JSON.stringify({ level: dead ? "error" : "warn", event: dead ? "notification.dead_letter" : "notification.retry", deliveryId: id, attempts }));
  }
  return true;
}

/** Sends specific queued emails now (right after notify), leaving failures to the job. */
export async function sendQueuedEmails(ids: readonly string[], deps: SendDeps): Promise<void> {
  for (const id of ids) await sendOne(id, deps);
}

/** NOTIF-03 job: sends every due delivery, including retries and abandoned claims. */
export async function sendDueEmails(deps: SendDeps): Promise<{ processed: number }> {
  const now = deps.clock.now();
  const due = await DeliveryModel.find(
    {
      $or: [
        { status: "pending", nextAttemptAt: op({ $lte: now }) },
        { status: "sending", lockedUntil: op({ $lte: now }) },
      ],
    },
    { _id: 1 },
  )
    .sort({ nextAttemptAt: 1 })
    .limit(MAX_PER_RUN)
    .lean();
  let processed = 0;
  for (const { _id } of due) if (await sendOne(_id, deps)) processed += 1;
  return { processed };
}

const noInput = z.object({});

/** POST /api/v1/jobs/notifications, every few minutes, with the job secret. */
export const notificationJobDefinition = {
  name: "jobs.notifications",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => {
    const emails = await sendDueEmails(ctx.deps);
    const pushes = await sendDuePushes(ctx.deps);
    return { processed: emails.processed + pushes.pushed };
  },
} satisfies GuardDefinition<typeof noInput, { processed: number }>;
