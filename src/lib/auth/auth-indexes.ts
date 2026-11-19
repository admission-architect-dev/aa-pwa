import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/**
 * Indexes for the collections Better Auth writes. Its MongoDB adapter doesn't
 * create them, and without a unique index on users.email two simultaneous
 * sign-ups with the same email would create two accounts.
 *
 * These models exist only to declare indexes (the documents belong to Better
 * Auth). Development and tests build them automatically (autoIndex); staging
 * and production get them from the deploy step (risk register R8).
 */
const indexOnly = { versionKey: false, strict: false } as const;

const sessionIndexSchema = new Schema({ _id: String }, { ...indexOnly, collection: "sessions" });
sessionIndexSchema.index({ token: 1 }, { unique: true });
sessionIndexSchema.index({ userId: 1 });
sessionIndexSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const accountIndexSchema = new Schema({ _id: String }, { ...indexOnly, collection: "accounts" });
accountIndexSchema.index({ userId: 1 });
accountIndexSchema.index({ providerId: 1, accountId: 1 }, { unique: true });

const verificationIndexSchema = new Schema({ _id: String }, { ...indexOnly, collection: "verifications" });
verificationIndexSchema.index({ identifier: 1 });
verificationIndexSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const authIndexModels = [
  defineModel("BetterAuthSessionIndexes", sessionIndexSchema),
  defineModel("BetterAuthAccountIndexes", accountIndexSchema),
  defineModel("BetterAuthVerificationIndexes", verificationIndexSchema),
];
