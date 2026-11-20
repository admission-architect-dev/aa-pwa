import "server-only";

import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { ageOn } from "@/lib/time/age";

import type { SessionUser } from "./session";
import { ADULT_AGE, UserModel } from "./user.model";

/**
 * AUTH-08 policy guard: payments, uploads, bookings and internships call this
 * first. A student still waiting for guardian consent is refused with
 * 403 CONSENT_REQUIRED, unless they have turned 18 since (then they're let
 * through and their account becomes active).
 */
export async function assertGuardianConsent(user: SessionUser, deps: Pick<ServerDeps, "clock">): Promise<void> {
  if (user.status !== "pending_guardian_consent") return;
  const record = await UserModel.findById(user.id).select({ dateOfBirth: 1 }).lean();
  const now = deps.clock.now();
  if (record?.dateOfBirth && ageOn(record.dateOfBirth, now) >= ADULT_AGE) {
    await UserModel.updateOne({ _id: user.id, status: "pending_guardian_consent" }, { $set: { status: "active", updatedAt: now } });
    return;
  }
  throw new AppError("CONSENT_REQUIRED", "A parent or guardian needs to approve your account before you can do this.");
}
