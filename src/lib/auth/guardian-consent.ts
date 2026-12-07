import "server-only";

import { recordAudit } from "@/lib/audit/record-audit";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { ageOn } from "@/lib/time/age";

import type { SessionUser } from "./session";
import { ADULT_AGE, UserModel } from "./user.model";

/**
 * #41 / AUTH-08: a student waiting for parent approval who has turned 18 (by the
 * app clock) no longer needs it. Switches the account to active in one
 * conditional update, so two requests at once activate and audit it only once.
 * Returns true if the account is (now) free of the wait.
 */
export async function activateIfAdult(userId: string, now: Date): Promise<boolean> {
  const record = await UserModel.findById(userId).select({ dateOfBirth: 1 }).lean<{ dateOfBirth?: string | null }>();
  if (!record?.dateOfBirth || ageOn(record.dateOfBirth, now) < ADULT_AGE) return false;
  const result = await UserModel.updateOne({ _id: userId, status: "pending_guardian_consent" }, { $set: { status: "active", updatedAt: now } });
  if (result.modifiedCount === 1) {
    await recordAudit({
      actor: { type: "system", job: "adult-activation" },
      action: "guardian.consent_not_needed",
      targetType: "user",
      targetId: userId,
      before: { status: "pending_guardian_consent" },
      after: { status: "active" },
    });
  }
  return true;
}

/**
 * AUTH-08 policy guard: payments, uploads, bookings and internships call this
 * first. A student still waiting for guardian consent is refused with
 * 403 CONSENT_REQUIRED, unless they have turned 18 since (then they're let
 * through and their account becomes active).
 */
export async function assertGuardianConsent(user: SessionUser, deps: Pick<ServerDeps, "clock">): Promise<void> {
  if (user.status !== "pending_guardian_consent") return;
  if (await activateIfAdult(user.id, deps.clock.now())) return;
  throw new AppError("CONSENT_REQUIRED", "A parent or guardian needs to approve your account before you can do this.");
}
