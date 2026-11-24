import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { NOTIFICATION_TYPES, type NotificationType } from "../notification-types";

const TYPE_KEYS = Object.keys(NOTIFICATION_TYPES);

/** NOTIF-01 in-app notification (the notification centre). */
export type NotificationRecord = {
  _id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string | null;
  readAt: Date | null;
  /** App clock. */
  createdAt: Date;
};

const notificationSchema = new Schema<NotificationRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    type: { type: String, required: true, enum: TYPE_KEYS },
    title: { type: String, required: true },
    body: { type: String, required: true },
    href: { type: String, default: null },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "notifications", versionKey: false, strict: true },
);
notificationSchema.index({ userId: 1, _id: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export const NotificationModel = defineModel<NotificationRecord>("Notification", notificationSchema);

export const DELIVERY_STATUSES = ["pending", "sending", "sent", "dead"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/**
 * NOTIF-03: one email waiting to be sent, sent, or given up on (dead letter).
 * The address is copied at queue time so a later change can't redirect it.
 */
export type DeliveryRecord = {
  _id: string;
  notificationId: string | null;
  userId: string;
  type: NotificationType;
  to: string;
  subject: string;
  text: string;
  status: DeliveryStatus;
  /** Failed sends so far. */
  attempts: number;
  nextAttemptAt: Date;
  /** While "sending": the claim runs out at this time (a crashed sender releases it). */
  lockedUntil: Date | null;
  lastError: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const deliverySchema = new Schema<DeliveryRecord>(
  {
    _id: ID_FIELD,
    notificationId: { type: String, default: null },
    userId: { type: String, required: true },
    type: { type: String, required: true, enum: TYPE_KEYS },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    status: { type: String, required: true, enum: DELIVERY_STATUSES, default: "pending" },
    attempts: { type: Number, required: true, default: 0 },
    nextAttemptAt: { type: Date, required: true },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
    sentAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "notificationDeliveries", versionKey: false, strict: true },
);
deliverySchema.index({ status: 1, nextAttemptAt: 1 });
deliverySchema.index({ status: 1, lockedUntil: 1 });
deliverySchema.index({ status: 1, _id: -1 });

export const DeliveryModel = defineModel<DeliveryRecord>("NotificationDelivery", deliverySchema);

/** Optional categories the person switched off (NOTIF-01). Absent = all on. */
export type NotificationPreferenceRecord = {
  /** The user id. */
  _id: string;
  emailOff: string[];
  updatedAt: Date;
};

const preferenceSchema = new Schema<NotificationPreferenceRecord>(
  {
    _id: { type: String, required: true },
    emailOff: { type: [String], default: [] },
    updatedAt: { type: Date, required: true },
  },
  { collection: "notificationPreferences", versionKey: false, strict: true },
);

export const NotificationPreferenceModel = defineModel<NotificationPreferenceRecord>("NotificationPreference", preferenceSchema);
