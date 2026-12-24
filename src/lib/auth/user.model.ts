import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";
import { ageOn } from "@/lib/time/age";
import { ROLES, type Role } from "@/lib/permissions/roles";

/**
 * Account lifecycle (SRD 3.3). Better Auth only knows "email verified or not";
 * this status carries the rest. Later branches add the transitions for
 * guardian consent (AUTH-08), locks/suspension and deletion (AUTH-10).
 */
export const ACCOUNT_STATUSES = [
  "pending_verification",
  // AUTH-04: signed up with Google; date of birth, country and Terms still to give (SRD 3.3 step 1).
  "pending_profile",
  "pending_guardian_consent",
  "active",
  "suspended",
  "deactivated",
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Statuses that count as signed in. Under-18s awaiting consent may browse free content (SRD 3.3 step 4). */
export const SIGNED_IN_STATUSES: ReadonlySet<AccountStatus> = new Set(["active", "pending_guardian_consent"]);

/** Signed in only to finish the account (the "profile-incomplete" access rule); signed out everywhere else. */
export const PROFILE_INCOMPLETE_STATUSES: ReadonlySet<AccountStatus> = new Set(["pending_profile"]);

/** Signed in, including accounts still finishing their profile. */
export const SIGNED_IN_OR_PROFILE_STATUSES: ReadonlySet<AccountStatus> = new Set([...SIGNED_IN_STATUSES, ...PROFILE_INCOMPLETE_STATUSES]);

/**
 * What a mentor does for us (owner decision, 24 Dec 2026). Internal: admins tick it on the
 * mentor's account and it's never shown to students. It changes no permission.
 */
export const MENTOR_JOBS = ["counsellor", "internship_mentor"] as const;
export type MentorJob = (typeof MENTOR_JOBS)[number];

/**
 * The `users` collection, owned by Better Auth (it creates and signs in
 * users). This model is for our own reads and for the fields Better Auth
 * doesn't manage (status). Never write `email`, `emailVerified` or ids here
 * except through the flows in src/features/auth.
 */
export type UserRecord = {
  _id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  role: Role;
  status: AccountStatus;
  dateOfBirth: string | null;
  countryCode: string | null;
  termsVersion: string | null;
  termsAcceptedAt: Date | null;
  /** Missing until an admin ticks one. */
  mentorJobs?: MentorJob[];
  createdAt: Date;
  updatedAt: Date;
};

const userSchema = new Schema<UserRecord>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    emailVerified: { type: Boolean, required: true, default: false },
    image: { type: String, default: null },
    role: { type: String, enum: ROLES, required: true, default: "student" },
    status: { type: String, enum: ACCOUNT_STATUSES, required: true, default: "pending_verification" },
    dateOfBirth: { type: String, default: null },
    countryCode: { type: String, default: null },
    termsVersion: { type: String, default: null },
    termsAcceptedAt: { type: Date, default: null },
    mentorJobs: { type: [{ type: String, enum: MENTOR_JOBS }], default: undefined },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  // Better Auth sets createdAt/updatedAt itself.
  { collection: "users", versionKey: false, strict: true },
);
// Better Auth's adapter doesn't create this; it stops duplicate accounts from parallel sign-ups.
userSchema.index({ email: 1 }, { unique: true });

export const UserModel = defineModel<UserRecord>("User", userSchema);

/** Age at which guardian consent is no longer needed (SRD 3.3 step 4). [TBC] configurable. */
export const ADULT_AGE = 18;

/** Status once the email is confirmed: under-18s wait for guardian consent (SRD 3.3 step 4). */
export function statusAfterEmailConfirmed(dateOfBirth: string | null, now: Date): AccountStatus {
  return dateOfBirth && ageOn(dateOfBirth, now) < ADULT_AGE ? "pending_guardian_consent" : "active";
}
