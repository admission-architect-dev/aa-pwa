import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";
import type { Role } from "@/lib/permissions/roles";

/** Who did it (AUD-01: "actor ID and role"). "system" is a background job. */
export type AuditActor =
  | { type: "user"; id: string; role: Role }
  | { type: "guest" }
  | { type: "system"; job: string };

/**
 * AUD-01 audit entry: timestamp, actor ID and role, action, target type and
 * ID, IP, user agent, requestId, before/after. Never store passwords, tokens,
 * OTPs or payment card data in before/after.
 */
export type AuditEntry = {
  _id: string;
  actor: AuditActor;
  /** Dotted action name, e.g. "lead.status_changed". */
  action: string;
  targetType: string;
  targetId: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

const auditEntrySchema = new Schema<AuditEntry>(
  {
    _id: ID_FIELD,
    actor: { type: Schema.Types.Mixed, required: true },
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: { type: String, default: null, index: true },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    requestId: { type: String, default: null },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
  },
  { collection: "auditLog", versionKey: false, strict: true, timestamps: { createdAt: true, updatedAt: false } },
);
auditEntrySchema.index({ createdAt: -1 });

/*
 * Append-only, enforced twice:
 * 1. Here, in the app: every update/delete path throws.
 * 2. In MongoDB (AUD-01): the app's database user gets a custom role allowing
 *    only insert and find on this collection. That is Atlas configuration owned
 *    by the backend developer (DATABASE_AND_LIVE_LECTURES_PLAN A4).
 */
const BLOCKED_OPERATIONS = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;

for (const operation of BLOCKED_OPERATIONS) {
  auditEntrySchema.pre(operation, function blockMutation() {
    throw new Error(`auditLog is append-only: ${operation} is not allowed`);
  });
}
// Document methods (entry.updateOne(), entry.deleteOne()) and Model.bulkWrite skip query hooks.
for (const operation of ["updateOne", "deleteOne"] as const) {
  auditEntrySchema.pre(operation, { document: true, query: false }, function blockDocumentMutation() {
    throw new Error(`auditLog is append-only: ${operation} is not allowed`);
  });
}
auditEntrySchema.pre("bulkWrite", function blockBulkWrite() {
  throw new Error("auditLog is append-only: bulkWrite is not allowed");
});
auditEntrySchema.pre("save", function blockResave() {
  if (!this.isNew) throw new Error("auditLog is append-only: existing entries cannot be changed");
});

export const AuditEntryModel = defineModel<AuditEntry>("AuditEntry", auditEntrySchema);
