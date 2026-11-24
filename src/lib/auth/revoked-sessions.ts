import "server-only";

import { createHash } from "node:crypto";

import mongoose, { Schema } from "mongoose";

import { recordAudit } from "@/lib/audit/record-audit";
import { defineModel } from "@/lib/db/connect";
import type { EmailSender } from "@/lib/email/send-email";
import { getHold, setHold } from "@/lib/rate-limit/rate-limit";
import { type Clock, DAY_MS } from "@/lib/time/clock";

import { UserModel } from "./user.model";

/**
 * Sessions we ended, kept 30 days as SHA-256 hashes of their tokens, so a
 * reused cookie can be told apart from an ordinary expired one (SRD 4.1 step 5:
 * "the next request fails immediately and the user is emailed").
 */
export type RevokeReason =
  | "logout"
  | "device_sign_out"
  | "all_devices"
  | "password_reset"
  | "password_change"
  | "staff_limit"
  | "idle"
  | "country_change"
  | "role_change"
  // AUTH-10: the person asked for their account to be deleted.
  | "account_deleted"
  // ADM: an Admin suspended the account or reset its two-step set-up.
  | "suspended"
  | "mfa_reset"
  // RBAC-04: a password-only Admin session not verified in time, or after too many wrong codes.
  | "mfa_timeout"
  | "mfa_failed";

type RevokedSessionRecord = { _id: string; userId: string; reason: RevokeReason; revokedAt: Date; expiresAt: Date };

const revokedSessionSchema = new Schema<RevokedSessionRecord>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true },
    reason: { type: String, required: true },
    revokedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "revokedSessions", versionKey: false, strict: true },
);
revokedSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RevokedSessionModel = defineModel<RevokedSessionRecord>("RevokedSession", revokedSessionSchema);

const KEEP_MS = 30 * DAY_MS;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The session cookie is "<token>.<signature>"; the token is what the database holds. */
export function tokenFromCookieValue(cookieValue: string): string {
  return cookieValue.split(".")[0] ?? "";
}

type SessionRow = { _id: string; token: string; userId: string };

function sessions() {
  return mongoose.connection.collection<SessionRow>("sessions");
}

/**
 * Ends the user's sessions that match, recording each as revoked first.
 * `onlyToken` ends one session; `exceptToken` keeps the caller's own.
 */
export async function revokeSessions(
  userId: string,
  reason: RevokeReason,
  clock: Clock,
  options: { onlyToken?: string; onlySessionId?: string; exceptToken?: string } = {},
): Promise<number> {
  const rows = await sessions()
    .find({ userId }, { projection: { _id: 1, token: 1, userId: 1 } })
    .toArray();
  const targets = rows.filter(
    (row) =>
      (options.onlyToken === undefined || row.token === options.onlyToken) &&
      (options.onlySessionId === undefined || row._id === options.onlySessionId) &&
      (options.exceptToken === undefined || row.token !== options.exceptToken),
  );
  if (targets.length === 0) return 0;
  const now = clock.now();
  await RevokedSessionModel.bulkWrite(
    targets.map((row) => ({
      updateOne: {
        filter: { _id: hashSessionToken(row.token) },
        update: { $set: { userId, reason, revokedAt: now, expiresAt: new Date(now.getTime() + KEEP_MS) } },
        upsert: true,
      },
    })),
  );
  await sessions().deleteMany({ _id: { $in: targets.map((row) => row._id) } });
  return targets.length;
}

/** Was this session token ended by us (not merely expired)? */
export async function findRevokedSession(token: string): Promise<{ userId: string; reason: RevokeReason } | null> {
  const record = await RevokedSessionModel.findById(hashSessionToken(token)).lean();
  return record ? { userId: record.userId, reason: record.reason } : null;
}

const UNUSUAL_ACTIVITY_COOLDOWN_MS = DAY_MS;

/**
 * Emails the account owner about a reused or suspicious session, at most once
 * a day (decision 2026-11-20), so retries can't flood their inbox.
 */
export async function notifyUnusualActivity(
  userId: string,
  kind: "revoked_session_reused" | "country_change",
  deps: { clock: Clock; email: EmailSender; appUrl: string },
): Promise<void> {
  if (await getHold("auth.unusual-activity-email", userId, deps.clock)) return;
  await setHold("auth.unusual-activity-email", userId, new Date(deps.clock.now().getTime() + UNUSUAL_ACTIVITY_COOLDOWN_MS));
  const user = await UserModel.findById(userId).lean();
  if (!user) return;
  const what =
    kind === "country_change"
      ? "One of your sessions was used from a different country, so we signed it out."
      : "Someone tried to use a session that had already been signed out. It was refused.";
  await deps.email.send({
    to: user.email,
    subject: "Unusual activity on your Admission Architect account",
    text: [
      `Hi ${user.name},`,
      "",
      what,
      `If this wasn't you, change your password at ${deps.appUrl}/settings and sign out of all devices there.`,
    ].join("\n"),
  });
  await recordAudit({ actor: { type: "system", job: "auth.session-guard" }, action: `auth.${kind}`, targetType: "user", targetId: userId });
}
