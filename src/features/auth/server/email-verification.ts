import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { Schema } from "mongoose";

import { convertLeadForVerifiedUser } from "@/features/leads/server/lead-conversion";
import { recordAudit } from "@/lib/audit/record-audit";
import { isSafeNextPath } from "@/lib/auth/next-path";
import { type AccountStatus, statusAfterEmailConfirmed, UserModel } from "@/lib/auth/user.model";
import { defineModel } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { RequestMeta } from "@/lib/http/request-meta";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

/**
 * AUTH-02 email verification links: single-use, valid 24 hours, stored only as
 * a SHA-256 hash. Our own instead of Better Auth's, whose links are signed
 * JWTs that stay reusable until they expire and are never stored.
 */
const LINK_LIFETIME_MS = DAY_MS;

type VerificationTokenRecord = {
  _id: string;
  userId: string;
  expiresAt: Date;
  usedAt: Date | null;
};

const verificationTokenSchema = new Schema<VerificationTokenRecord>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { collection: "emailVerificationTokens", versionKey: false, strict: true },
);
// Expired links are removed by MongoDB; validity itself is checked against the app clock.
verificationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const VerificationTokenModel = defineModel<VerificationTokenRecord>("EmailVerificationToken", verificationTokenSchema);

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Creates a fresh link for `userId` and cancels any earlier unused ones, so
 * only the newest email works. `next` is the page the person was on their way to.
 */
export async function issueVerificationLink(userId: string, deps: ServerDeps, next?: string): Promise<string> {
  const now = deps.clock.now();
  await VerificationTokenModel.updateMany({ userId, usedAt: null }, { $set: { usedAt: now } });
  const token = randomBytes(32).toString("base64url");
  await VerificationTokenModel.create({
    _id: hashToken(token),
    userId,
    expiresAt: new Date(now.getTime() + LINK_LIFETIME_MS),
    usedAt: null,
  });
  return `${deps.env.appUrl}/verify-email?token=${token}${isSafeNextPath(next) ? `&next=${encodeURIComponent(next)}` : ""}`;
}

export async function sendVerificationEmail(to: { email: string; name: string }, url: string, deps: ServerDeps): Promise<void> {
  await deps.email.send({
    to: to.email,
    subject: "Confirm your email address",
    text: [
      `Hi ${to.name},`,
      "",
      "Confirm your email address to finish creating your Admission Architect account:",
      url,
      "",
      "The link works once and expires in 24 hours. If you didn't sign up, you can ignore this email.",
    ].join("\n"),
  });
}

/** Sent instead of a verification link when someone signs up with an email that already has an account. */
export async function sendExistingAccountNotice(to: { email: string; name: string }, deps: ServerDeps): Promise<void> {
  await deps.email.send({
    to: to.email,
    subject: "Someone tried to sign up with your email",
    text: [
      `Hi ${to.name},`,
      "",
      "Someone tried to create an Admission Architect account with this email address, which already has an account.",
      `If it was you, sign in at ${deps.env.appUrl}/login or reset your password there.`,
      "If it wasn't you, you don't need to do anything.",
    ].join("\n"),
  });
}

const INVALID_LINK = "This link is invalid or has already been used. Request a new one from the sign-in page.";

/**
 * Uses a verification link (once). Marks the email verified and moves the
 * account on: under-18s to pending_guardian_consent, everyone else to active.
 */
export async function consumeVerificationToken(token: string, meta: RequestMeta, deps: ServerDeps): Promise<{ status: AccountStatus }> {
  const now = deps.clock.now();
  // Atomic: of two simultaneous uses, only one finds usedAt still null.
  const record = await VerificationTokenModel.findOneAndUpdate(
    { _id: hashToken(token), usedAt: null },
    { $set: { usedAt: now } },
    { returnDocument: "before", lean: true },
  );
  if (!record) throw new AppError("VALIDATION_FAILED", INVALID_LINK, [{ field: "token", code: "invalid_token", message: INVALID_LINK }]);
  if (record.expiresAt.getTime() <= now.getTime()) {
    const expired = "This link has expired. Request a new one from the sign-in page.";
    throw new AppError("VALIDATION_FAILED", expired, [{ field: "token", code: "expired_token", message: expired }]);
  }

  const user = await UserModel.findById(record.userId).lean();
  if (!user || user.status !== "pending_verification") {
    throw new AppError("VALIDATION_FAILED", INVALID_LINK, [{ field: "token", code: "invalid_token", message: INVALID_LINK }]);
  }
  const status = statusAfterEmailConfirmed(user.dateOfBirth, now);
  await UserModel.updateOne(
    { _id: user._id, status: "pending_verification" },
    { $set: { emailVerified: true, status, updatedAt: now } },
  );
  await recordAudit({
    actor: { type: "user", id: user._id, role: user.role },
    action: "user.email_verified",
    targetType: "user",
    targetId: user._id,
    meta,
    before: { status: user.status },
    after: { status },
  });
  if (user.role === "student") await convertLeadForVerifiedUser({ id: user._id, email: user.email }, deps);
  return { status };
}
