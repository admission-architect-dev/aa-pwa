import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";

import { OPTIONAL_CATEGORIES, type OptionalCategory } from "../notification-types";
import { DeliveryModel, NotificationModel, NotificationPreferenceModel } from "./notification.model";

const PAGE_SIZE = 50;

export type NotificationView = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  createdAt: string;
};

/** The caller's own notifications, newest first (RBAC-02: scoped to the user). */
export async function listOwnNotifications(user: SessionUser): Promise<{ items: NotificationView[]; unread: number }> {
  const [records, unread] = await Promise.all([
    NotificationModel.find({ userId: user.id }).sort({ _id: -1 }).limit(PAGE_SIZE).lean(),
    NotificationModel.countDocuments({ userId: user.id, readAt: null }),
  ]);
  return {
    unread,
    items: records.map((record) => ({
      id: record._id,
      title: record.title,
      body: record.body,
      href: record.href,
      read: record.readAt !== null,
      createdAt: record.createdAt.toISOString(),
    })),
  };
}

export async function countUnread(user: SessionUser): Promise<number> {
  return NotificationModel.countDocuments({ userId: user.id, readAt: null });
}

const markReadSchema = z.object({ notificationId: z.uuid() });

/** Marks one of the caller's notifications read. Someone else's id answers 404. */
export const markNotificationReadDefinition = {
  name: "notifications.mark-read",
  access: { kind: "authenticated" },
  input: markReadSchema,
  handler: async (input, ctx) => {
    if (!ctx.user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const result = await NotificationModel.updateOne(
      { _id: input.notificationId, userId: ctx.user.id },
      { $set: { readAt: ctx.deps.clock.now() } },
    );
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "Notification not found.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof markReadSchema, { ok: true }>;

const noInput = z.object({});

export const markAllReadDefinition = {
  name: "notifications.mark-all-read",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    if (!ctx.user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const result = await NotificationModel.updateMany({ userId: ctx.user.id, readAt: null }, { $set: { readAt: ctx.deps.clock.now() } });
    return { updated: result.modifiedCount };
  },
} satisfies GuardDefinition<typeof noInput, { updated: number }>;

const CATEGORY_KEYS = Object.keys(OPTIONAL_CATEGORIES) as [OptionalCategory, ...OptionalCategory[]];

export async function getOwnPreferences(user: SessionUser): Promise<Record<OptionalCategory, boolean>> {
  const record = await NotificationPreferenceModel.findById(user.id).lean();
  const off = new Set(record?.emailOff ?? []);
  return Object.fromEntries(CATEGORY_KEYS.map((key) => [key, !off.has(key)])) as Record<OptionalCategory, boolean>;
}

const preferencesSchema = z.object({ emailOn: z.array(z.enum(CATEGORY_KEYS)).max(CATEGORY_KEYS.length) });

/** NOTIF-01: switch optional email categories on or off. Transactional email can't be switched off. */
export const updatePreferencesDefinition = {
  name: "notifications.update-preferences",
  access: { kind: "authenticated" },
  input: preferencesSchema,
  rateLimit: { limit: 30, windowMs: 60 * 60 * 1000 },
  handler: async (input, ctx) => {
    if (!ctx.user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const emailOff = CATEGORY_KEYS.filter((key) => !input.emailOn.includes(key));
    await NotificationPreferenceModel.updateOne(
      { _id: ctx.user.id },
      { $set: { emailOff, updatedAt: ctx.deps.clock.now() } },
      { upsert: true },
    );
    return { emailOff };
  },
} satisfies GuardDefinition<typeof preferencesSchema, { emailOff: OptionalCategory[] }>;

// ─── Admin: failed deliveries (NOTIF-03) ───────────────────────────────────

export type FailedDeliveryView = {
  id: string;
  type: string;
  /** Partly masked (SRD 5.4: personal data in admin views kept to what's needed). */
  to: string;
  subject: string;
  attempts: number;
  lastError: string | null;
  updatedAt: string;
};

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 2)}${"•".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

export async function listFailedDeliveries(): Promise<{ dead: FailedDeliveryView[]; retrying: number }> {
  const [dead, retrying] = await Promise.all([
    DeliveryModel.find({ status: "dead" }).sort({ _id: -1 }).limit(100).lean(),
    DeliveryModel.countDocuments({ status: "pending", attempts: op({ $gt: 0 }) }),
  ]);
  return {
    retrying,
    dead: dead.map((record) => ({
      id: record._id,
      type: record.type,
      to: maskEmail(record.to),
      subject: record.subject,
      attempts: record.attempts,
      lastError: record.lastError,
      updatedAt: record.updatedAt.toISOString(),
    })),
  };
}

const retrySchema = z.object({ deliveryId: z.uuid() });

/** Puts a dead-letter email back in the queue for the next job run. */
export const retryDeliveryDefinition = {
  name: "notifications.retry-delivery",
  access: { kind: "permission", permission: "notification:monitor" },
  input: retrySchema,
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const result = await DeliveryModel.updateOne(
      { _id: input.deliveryId, status: "dead" },
      { $set: { status: "pending", attempts: 0, nextAttemptAt: now, lockedUntil: null, updatedAt: now } },
    );
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "That email isn't waiting for a retry.");
    await recordAudit({ actor: actorOf(ctx.user), action: "notification.retried", targetType: "notificationDelivery", targetId: input.deliveryId, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof retrySchema, { ok: true }>;
