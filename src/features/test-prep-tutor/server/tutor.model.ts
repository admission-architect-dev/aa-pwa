import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/**
 * KB-09: tutor uses per person per UTC day. _id = "<user>:<day>". Expires a
 * day after its day ends. No questions or answers are stored.
 */
export type TutorQuotaRecord = { _id: string; userId: string; count: number; expiresAt: Date };

const quotaSchema = new Schema<TutorQuotaRecord>(
  { _id: { type: String, required: true }, userId: { type: String, required: true }, count: { type: Number, required: true }, expiresAt: { type: Date, required: true } },
  { collection: "tutorQuota", versionKey: false, strict: true },
);
quotaSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
quotaSchema.index({ userId: 1 });

export const TutorQuotaModel = defineModel<TutorQuotaRecord>("TutorQuota", quotaSchema);
