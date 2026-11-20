import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/** AUTH-08: a student's invitation to a parent or guardian. The token is stored only as a SHA-256 hash. */
export type GuardianInviteRecord = {
  _id: string;
  studentId: string;
  guardianEmail: string;
  tokenHash: string;
  expiresAt: Date;
  /** Set when approved, declined or replaced by a newer invite. */
  usedAt: Date | null;
  createdAt: Date;
};

const guardianInviteSchema = new Schema<GuardianInviteRecord>(
  {
    _id: { type: String, required: true },
    studentId: { type: String, required: true, index: true },
    guardianEmail: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "guardianInvites", versionKey: false, strict: true },
);
// Expired invites are deleted a day after they lapse.
guardianInviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const GuardianInviteModel = defineModel<GuardianInviteRecord>("GuardianInvite", guardianInviteSchema);

export const GUARDIAN_LINK_STATUSES = ["pending", "accepted", "revoked"] as const;

/**
 * AUTH-08 consent record / RBAC-05 parent link (SRD data model `guardian_links`):
 * who consented, when, from which IP, to which policy version.
 */
export type GuardianLinkRecord = {
  _id: string;
  guardianId: string;
  studentId: string;
  status: (typeof GUARDIAN_LINK_STATUSES)[number];
  consentAt: Date | null;
  ip: string | null;
  userAgent: string | null;
  policyVersion: string;
  createdAt: Date;
  updatedAt: Date;
};

const guardianLinkSchema = new Schema<GuardianLinkRecord>(
  {
    _id: { type: String, required: true },
    guardianId: { type: String, required: true, index: true },
    studentId: { type: String, required: true, index: true },
    status: { type: String, enum: GUARDIAN_LINK_STATUSES, required: true },
    consentAt: { type: Date, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    policyVersion: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "guardianLinks", versionKey: false, strict: true },
);
guardianLinkSchema.index({ guardianId: 1, studentId: 1 }, { unique: true });

export const GuardianLinkModel = defineModel<GuardianLinkRecord>("GuardianLink", guardianLinkSchema);
