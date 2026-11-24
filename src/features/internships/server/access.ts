import "server-only";

import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors/app-error";

import { type EnrolmentRecord, EnrolmentModel, type PartnerOrgRecord, PartnerOrgModel, type ProgrammeRecord, ProgrammeModel } from "./internship.model";

export function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

/** Programme managers (Admins) oversee every partner and programme. */
export function isManager(user: SessionUser): boolean {
  return user.permissions.has("internship:manage");
}

/** The organisation a partner user acts for (a partner belongs to one). */
export async function orgOf(user: SessionUser): Promise<PartnerOrgRecord | null> {
  if (user.role !== "partner") return null;
  return PartnerOrgModel.findOne({ memberIds: user.id }).lean<PartnerOrgRecord>();
}

/** VINT-04: everything a partner sees is scoped to their organisation. */
export async function canActForOrg(user: SessionUser, orgId: string): Promise<boolean> {
  if (isManager(user)) return true;
  const org = await orgOf(user);
  return org?._id === orgId;
}

/**
 * A programme the caller may manage. Anything else is 404, never 403, so one
 * partner can't learn what another partner has (VINT-04 acceptance).
 */
export async function managedProgramme(user: SessionUser, programmeId: string): Promise<ProgrammeRecord> {
  const programme = await ProgrammeModel.findById(programmeId).lean<ProgrammeRecord>();
  if (!programme || !(await canActForOrg(user, programme.orgId))) throw new AppError("NOT_FOUND", "Programme not found.");
  return programme;
}

/** An enrolment its partner organisation or a manager may act on. */
export async function managedEnrolment(user: SessionUser, enrolmentId: string): Promise<EnrolmentRecord> {
  const enrolment = await EnrolmentModel.findById(enrolmentId).lean<EnrolmentRecord>();
  if (!enrolment || !(await canActForOrg(user, enrolment.orgId))) throw new AppError("NOT_FOUND", "Intern not found.");
  return enrolment;
}

/** The student's own enrolment. */
export async function ownEnrolment(user: SessionUser, enrolmentId: string): Promise<EnrolmentRecord> {
  const enrolment = await EnrolmentModel.findById(enrolmentId).lean<EnrolmentRecord>();
  if (!enrolment || enrolment.studentId !== user.id) throw new AppError("NOT_FOUND", "Internship not found.");
  return enrolment;
}

/** Whole years between a YYYY-MM-DD birth date and a moment. */
export function ageOn(dateOfBirth: string | null | undefined, now: Date): number | null {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const [year, month, day] = dateOfBirth.split("-").map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - year;
  if (now.getUTCMonth() + 1 < month || (now.getUTCMonth() + 1 === month && now.getUTCDate() < day)) age -= 1;
  return age;
}

/** "YYYY-MM-DD" for a day count after a date. */
export function plusDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function programmeEndDate(programme: Pick<ProgrammeRecord, "startDate" | "durationWeeks">): string {
  return plusDays(programme.startDate, programme.durationWeeks * 7 - 1);
}

/** Today's date in Pakistan, where students and the team are. */
export function todayIn(now: Date): string {
  return new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
