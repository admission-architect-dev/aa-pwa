import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { isAPIError } from "better-auth/api";
import { v7 as uuidv7 } from "uuid";
import { z } from "zod";

import { dateOfBirthSchema, MAX_SIGN_UP_AGE, newPasswordSchema } from "@/features/auth/schemas/auth.schema";
import { CURRENT_TERMS_VERSION, GUARDIAN_POLICY_VERSION } from "@/config/legal";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/record-audit";
import { authHeaders, getAuth } from "@/lib/auth/auth";
import { isPasswordBreached } from "@/lib/auth/breached-password";
import { GuardianInviteModel, GuardianLinkModel, type GuardianInviteRecord } from "@/lib/auth/guardian.model";
import { ADULT_AGE, UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import { ageOn } from "@/lib/time/age";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/lib/time/clock";
import { countryCodeSchema, emailSchema, personNameSchema } from "@/lib/validation/common";

import { applySetCookies } from "./set-cookies";

/** [TBC] Not set by the SRD: how long a guardian link works, and invites per student per hour. */
const INVITE_LIFETIME_MS = 7 * DAY_MS;
const INVITE_RULE = { limit: 3, windowMs: HOUR_MS };
const GONE = "This link has expired or was already used. Ask the student to send a new one.";

const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The live invite for a token, or 404 (unknown, used, replaced or expired all look the same). */
async function liveInvite(token: string, now: Date): Promise<GuardianInviteRecord> {
  const invite = await GuardianInviteModel.findOne({ tokenHash: hashToken(token), usedAt: null, expiresAt: op({ $gt: now }) }).lean();
  if (!invite) throw new AppError("NOT_FOUND", GONE);
  return invite;
}

// ─── Student invites a guardian (POST /guardians/invite) ───────────────────

const inviteSchema = z.object({ guardianEmail: emailSchema });

export const inviteGuardianDefinition = {
  name: "guardian.invite",
  access: { kind: "authenticated" },
  input: inviteSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (user.status !== "pending_guardian_consent") throw new AppError("FORBIDDEN", "Your account doesn't need a guardian's approval.");
    const student = await UserModel.findById(user.id).select({ email: 1, name: 1 }).lean();
    if (!student) throw new AppError("NOT_FOUND", "Account not found.");
    if (input.guardianEmail === student.email) {
      const message = "Enter your parent's or guardian's email, not your own.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "guardianEmail", code: "own_email", message }]);
    }
    const limited = await hitRateLimit("guardian.invite.user", user.id, INVITE_RULE, ctx.deps.clock);
    if (!limited.allowed) throw new AppError("RATE_LIMITED", "You've sent 3 invitations in the last hour. Try again later.");

    const now = ctx.deps.clock.now();
    // Only the newest link works.
    await GuardianInviteModel.updateMany({ studentId: user.id, usedAt: null }, { $set: { usedAt: now } });
    const token = randomBytes(32).toString("base64url");
    await GuardianInviteModel.create({
      _id: uuidv7(),
      studentId: user.id,
      guardianEmail: input.guardianEmail,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + INVITE_LIFETIME_MS),
      usedAt: null,
      createdAt: now,
    });
    const url = `${ctx.deps.env.appUrl}/guardian-consent?token=${encodeURIComponent(token)}`;
    const { deps } = ctx;
    ctx.defer(async () => {
      await deps.email.send({
        to: input.guardianEmail,
        subject: `${firstName(student.name)} asked you to approve their Admission Architect account`,
        text: [
          "Hello,",
          "",
          `${student.name} is under 18 and has created an account on Admission Architect, a study-abroad service. Before they can pay, upload documents, book sessions or join internships, a parent or guardian needs to approve.`,
          "",
          `Review and approve (or decline) here: ${url}`,
          "",
          "The link works once and expires in 7 days. If you don't know this student, you can ignore this email.",
        ].join("\n"),
      });
    });
    await recordAudit({ actor: { type: "user", id: user.id, role: user.role }, action: "guardian.invited", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { status: "invited" as const, guardianEmail: input.guardianEmail };
  },
} satisfies GuardDefinition<typeof inviteSchema, { status: "invited"; guardianEmail: string }>;

// ─── Guardian opens the link ───────────────────────────────────────────────

const tokenSchema = z.object({ token: z.string().trim().min(20).max(200) });

export const guardianInviteInfoDefinition = {
  name: "guardian.invite-info",
  access: { kind: "public" },
  input: tokenSchema,
  rateLimit: { limit: 30, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    const invite = await liveInvite(input.token, ctx.deps.clock.now());
    const student = await UserModel.findById(invite.studentId).select({ name: 1 }).lean();
    if (!student) throw new AppError("NOT_FOUND", GONE);
    // Only to the holder of the emailed link: lets the page offer "sign in" or "create an account".
    const accountExists = (await UserModel.exists({ email: invite.guardianEmail })) !== null;
    return { studentFirstName: firstName(student.name), guardianEmail: invite.guardianEmail, accountExists };
  },
} satisfies GuardDefinition<typeof tokenSchema, { studentFirstName: string; guardianEmail: string; accountExists: boolean }>;

// ─── Approve (POST /guardians/consent/{token}) ─────────────────────────────

const newAccountSchema = z.object({
  name: personNameSchema,
  password: newPasswordSchema,
  dateOfBirth: dateOfBirthSchema,
  countryCode: countryCodeSchema,
  acceptTerms: z.literal(true, "Accept the Terms and Privacy Policy to continue"),
});
const approveSchema = tokenSchema.extend({ newAccount: newAccountSchema.optional() });

type NewAccount = z.output<typeof newAccountSchema>;

/**
 * Checks who is approving, with no side effects: the signed-in Parent with the
 * invited email (their id), or valid details for a new Parent account.
 */
async function checkGuardian(invite: GuardianInviteRecord, input: z.output<typeof approveSchema>, ctx: GuardContext): Promise<{ existingId: string } | { newAccount: NewAccount }> {
  if (ctx.user) {
    const signedIn = await UserModel.findById(ctx.user.id).select({ email: 1, role: 1 }).lean();
    if (!signedIn || signedIn.email !== invite.guardianEmail || signedIn.role !== "parent") {
      throw new AppError("FORBIDDEN", "Sign out, then open the link again and sign in with the email it was sent to.");
    }
    return { existingId: ctx.user.id };
  }
  if (await UserModel.exists({ email: invite.guardianEmail })) throw signInFirst();
  const details = input.newAccount;
  if (!details) throw new AppError("UNAUTHENTICATED", "Create a parent account or sign in to approve.");
  const age = ageOn(details.dateOfBirth, ctx.deps.clock.now());
  if (age < ADULT_AGE || age > MAX_SIGN_UP_AGE) {
    const message = "A parent or guardian must be 18 or older.";
    throw new AppError("VALIDATION_FAILED", message, [{ field: "newAccount.dateOfBirth", code: "guardian_too_young", message }]);
  }
  if (await isPasswordBreached(details.password)) {
    const message = "This password has appeared in a data breach. Choose a different one.";
    throw new AppError("VALIDATION_FAILED", message, [{ field: "newAccount.password", code: "password_breached", message }]);
  }
  return { newAccount: details };
}

function signInFirst(): AppError {
  const message = "An account with this email already exists. Sign in with it, then open the link again.";
  return new AppError("FORBIDDEN", message, [{ field: "token", code: "sign_in_first", message }]);
}

/** Creates the Parent account from the link (confirmed: the link proves the email) and signs it in. Call only after claiming the invite. */
async function createParentAccount(invite: GuardianInviteRecord, details: NewAccount, ctx: GuardContext): Promise<string> {
  const now = ctx.deps.clock.now();
  const auth = getAuth(ctx.deps);
  let guardianId: string;
  try {
    const created = await auth.api.signUpEmail({
      body: {
        name: details.name,
        email: invite.guardianEmail,
        password: details.password,
        dateOfBirth: details.dateOfBirth,
        countryCode: details.countryCode,
        termsVersion: CURRENT_TERMS_VERSION,
        termsAcceptedAt: now,
      },
      headers: authHeaders(ctx.headers, ctx.meta),
    });
    guardianId = created.user.id;
  } catch (error) {
    if (isAPIError(error)) throw signInFirst();
    throw error;
  }
  // For an email that already exists, Better Auth answers with a made-up user (to hide
  // which emails are registered), so check the account really is the one just created.
  const real = await UserModel.exists({ _id: guardianId, email: invite.guardianEmail });
  if (!real) throw signInFirst();
  await UserModel.updateOne({ _id: guardianId }, { $set: { role: "parent", emailVerified: true, status: "active", updatedAt: now } });
  const signedIn = await auth.api.signInEmail({
    body: { email: invite.guardianEmail, password: details.password, rememberMe: true },
    headers: authHeaders(ctx.headers, ctx.meta),
    returnHeaders: true,
  });
  applySetCookies(signedIn.headers.get("set-cookie"), ctx.cookies);
  await recordAudit({ actor: { type: "user", id: guardianId, role: "parent" }, action: "user.registered", targetType: "user", targetId: guardianId, meta: ctx.meta, after: { method: "guardian_invite" } });
  return guardianId;
}

export const approveGuardianConsentDefinition = {
  name: "guardian.approve",
  access: { kind: "public" },
  input: approveSchema,
  rateLimit: { limit: 10, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const invite = await liveInvite(input.token, now);
    const student = await UserModel.findById(invite.studentId).select({ name: 1, email: 1, status: 1, role: 1 }).lean();
    if (!student || student.status !== "pending_guardian_consent") throw new AppError("NOT_FOUND", GONE);
    const guardian = await checkGuardian(invite, input, ctx);

    // Claim the link before creating anything: only one approval (or decline) gets past
    // here, so a lost race never leaves a Parent account without consent (code review 2026-11-21).
    const claimed = await GuardianInviteModel.updateOne({ _id: invite._id, usedAt: null }, { $set: { usedAt: now } });
    if (claimed.modifiedCount === 0) throw new AppError("NOT_FOUND", GONE);
    let guardianId: string;
    try {
      guardianId = "existingId" in guardian ? guardian.existingId : await createParentAccount(invite, guardian.newAccount, ctx);
    } catch (error) {
      // Give the link back so the guardian can try again.
      await GuardianInviteModel.updateOne({ _id: invite._id, usedAt: now }, { $set: { usedAt: null } });
      throw error;
    }
    await GuardianLinkModel.updateOne(
      { guardianId, studentId: student._id },
      {
        $set: { status: "accepted", consentAt: now, ip: ctx.meta.ip, userAgent: ctx.meta.userAgent, policyVersion: GUARDIAN_POLICY_VERSION, updatedAt: now },
        $setOnInsert: { _id: uuidv7(), createdAt: now },
      },
      { upsert: true },
    );
    await UserModel.updateOne({ _id: student._id, status: "pending_guardian_consent" }, { $set: { status: "active", updatedAt: now } });

    const { deps } = ctx;
    ctx.defer(async () => {
      await deps.email.send({
        to: student.email,
        subject: "Your parent or guardian approved your account",
        text: [`Hi ${firstName(student.name)},`, "", "Your parent or guardian approved your Admission Architect account. You can now use everything, including payments and bookings."].join("\n"),
      });
    });
    await recordAudit({
      actor: { type: "user", id: guardianId, role: "parent" },
      action: "guardian.consent_given",
      targetType: "user",
      targetId: student._id,
      meta: ctx.meta,
      after: { policyVersion: GUARDIAN_POLICY_VERSION },
    });
    return { status: "approved" as const };
  },
} satisfies GuardDefinition<typeof approveSchema, { status: "approved" }>;

// ─── Decline ───────────────────────────────────────────────────────────────

export const declineGuardianConsentDefinition = {
  name: "guardian.decline",
  access: { kind: "public" },
  input: tokenSchema,
  rateLimit: { limit: 10, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const invite = await liveInvite(input.token, now);
    const claimed = await GuardianInviteModel.updateOne({ _id: invite._id, usedAt: null }, { $set: { usedAt: now } });
    if (claimed.modifiedCount === 0) throw new AppError("NOT_FOUND", GONE);
    const student = await UserModel.findById(invite.studentId).select({ name: 1, email: 1 }).lean();
    if (student) {
      const { deps } = ctx;
      ctx.defer(async () => {
        await deps.email.send({
          to: student.email,
          subject: "Your parent or guardian declined",
          text: [`Hi ${firstName(student.name)},`, "", "The person you asked declined to approve your Admission Architect account. You can still use free content, or ask someone else from your account page."].join("\n"),
        });
      });
    }
    await recordAudit({ actor: { type: "guest" }, action: "guardian.consent_declined", targetType: "user", targetId: invite.studentId, meta: ctx.meta });
    return { status: "declined" as const };
  },
} satisfies GuardDefinition<typeof tokenSchema, { status: "declined" }>;
