import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { detectImageType, IMAGE_MIME, InvalidImageError, stripImageMetadata } from "@/lib/files/image-metadata";
import { deleteFile, putFile, readFile } from "@/lib/storage/file-store";
import { HOUR_MS } from "@/lib/time/clock";

import { COMPLETENESS_WEIGHTS, type Exam, type ScoreSource } from "../constants/profile.constants";
import { academicProfileSchema, personalDetailsSchema, testScoreSchema } from "../schemas/profile.schema";
import { ProfileModel, type ProfileRecord, TestScoreModel } from "./profile.model";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export type TestScoreView = { id: string; exam: Exam; component: string; score: number; takenOn: string | null; source: ScoreSource };

export type ProfileView = {
  name: string;
  email: string;
  countryCode: string | null;
  phone: string | null;
  city: string | null;
  timeZone: string | null;
  language: ProfileRecord["language"];
  hasPhoto: boolean;
  academic: Omit<ProfileRecord["academic"], "budget"> & {
    budget: { currency: string; min: number; max: number } | null;
  };
  testScores: TestScoreView[];
  /** PROF-04, 0–100. */
  completeness: number;
};

function emptyAcademic(): ProfileRecord["academic"] {
  return { currentLevel: null, institution: null, grade: null, targetLevel: null, targetCountries: [], majors: [], intake: null, budget: null };
}

/** PROF-04: weighted share of the configured fields that are filled in. */
export function completenessOf(profile: Pick<ProfileRecord, "phone" | "city" | "timeZone" | "photoFileId" | "academic"> | null, scoreCount: number): number {
  const academic = profile?.academic ?? emptyAcademic();
  const filled: Record<keyof typeof COMPLETENESS_WEIGHTS, boolean> = {
    phone: Boolean(profile?.phone),
    city: Boolean(profile?.city),
    timeZone: Boolean(profile?.timeZone),
    photo: Boolean(profile?.photoFileId),
    currentLevel: Boolean(academic.currentLevel),
    institution: Boolean(academic.institution),
    grade: Boolean(academic.grade),
    targetLevel: Boolean(academic.targetLevel),
    targetCountries: academic.targetCountries.length > 0,
    majors: academic.majors.length > 0,
    intake: Boolean(academic.intake),
    budget: Boolean(academic.budget),
    testScore: scoreCount > 0,
  };
  const keys = Object.keys(COMPLETENESS_WEIGHTS) as (keyof typeof COMPLETENESS_WEIGHTS)[];
  const total = keys.reduce((sum, key) => sum + COMPLETENESS_WEIGHTS[key], 0);
  const got = keys.reduce((sum, key) => sum + (filled[key] ? COMPLETENESS_WEIGHTS[key] : 0), 0);
  return Math.round((got / total) * 100);
}

export async function getProfileView(userId: string): Promise<ProfileView | null> {
  const [user, profile, scores] = await Promise.all([
    UserModel.findById(userId, { name: 1, email: 1, countryCode: 1 }).lean(),
    ProfileModel.findById(userId).lean(),
    TestScoreModel.find({ userId }).sort({ exam: 1, component: 1 }).lean(),
  ]);
  if (!user) return null;
  const academic = profile?.academic ?? emptyAcademic();
  return {
    name: user.name,
    email: user.email,
    countryCode: user.countryCode,
    phone: profile?.phone ?? null,
    city: profile?.city ?? null,
    timeZone: profile?.timeZone ?? null,
    language: profile?.language ?? "en",
    hasPhoto: Boolean(profile?.photoFileId),
    academic: {
      ...academic,
      targetCountries: [...academic.targetCountries],
      majors: [...academic.majors],
      budget: academic.budget ? { currency: academic.budget.currency, min: academic.budget.minMinor / 100, max: academic.budget.maxMinor / 100 } : null,
    },
    testScores: scores.map((score) => ({ id: score._id, exam: score.exam, component: score.component, score: score.score, takenOn: score.takenOn, source: score.source })),
    completeness: completenessOf(profile, scores.length),
  };
}

/** The caller's own profile (PROF-01). */
export async function getOwnProfile(user: SessionUser): Promise<ProfileView> {
  const view = await getProfileView(user.id);
  if (!view) throw new AppError("NOT_FOUND", "Account not found.");
  return view;
}

async function ensureProfile(userId: string, now: Date): Promise<void> {
  await ProfileModel.updateOne({ _id: userId }, { $setOnInsert: { language: "en", academic: emptyAcademic(), createdAt: now, updatedAt: now } }, { upsert: true });
}

/** PROF-01: name, phone, country, city, time zone and language. */
export const updatePersonalDetailsDefinition = {
  name: "profiles.update-personal",
  access: { kind: "authenticated" },
  input: personalDetailsSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    await ensureProfile(user.id, now);
    await UserModel.updateOne({ _id: user.id }, { $set: { name: input.name, countryCode: input.countryCode, updatedAt: now } });
    await ProfileModel.updateOne(
      { _id: user.id },
      { $set: { phone: input.phone, city: input.city, timeZone: input.timeZone, language: input.language, updatedAt: now } },
    );
    return { completeness: (await getOwnProfile(user)).completeness };
  },
} satisfies GuardDefinition<typeof personalDetailsSchema, { completeness: number }>;

const academicInput = z.object({ academic: z.unknown() });

/** PROF-02: academic profile. Validated against today's year from the app clock. */
export const updateAcademicProfileDefinition = {
  name: "profiles.update-academic",
  access: { kind: "authenticated" },
  input: academicInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const schema = academicProfileSchema(now);
    const parsed = schema.safeParse(input.academic);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        "Some fields are not valid.",
        parsed.error.issues.map((issue) => ({ field: issue.path.map(String).join("."), code: issue.code, message: issue.message })),
      );
    }
    const academic = parsed.data;
    await ensureProfile(user.id, now);
    await ProfileModel.updateOne(
      { _id: user.id },
      {
        $set: {
          academic: {
            ...academic,
            majors: [...new Set(academic.majors)],
            budget: academic.budget
              ? { currency: academic.budget.currency, minMinor: academic.budget.min * 100, maxMinor: academic.budget.max * 100 }
              : null,
          },
          updatedAt: now,
        },
      },
    );
    return { completeness: (await getOwnProfile(user)).completeness };
  },
} satisfies GuardDefinition<typeof academicInput, { completeness: number }>;

/** PROF-02/03: students add their own scores, always as self_reported. */
export const addTestScoreDefinition = {
  name: "profiles.add-score",
  access: { kind: "authenticated" },
  input: testScoreSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if ((await TestScoreModel.countDocuments({ userId: user.id })) >= 50) throw new AppError("QUOTA_EXCEEDED", "You can keep up to 50 scores.");
    const now = ctx.deps.clock.now();
    const [created] = await TestScoreModel.create([
      { userId: user.id, exam: input.exam, component: input.component, score: input.score, takenOn: input.takenOn, source: "self_reported", verifiedBy: null, createdAt: now, updatedAt: now },
    ]);
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof testScoreSchema, { id: string }>;

const scoreIdSchema = z.object({ scoreId: z.uuid() });

/** Students remove their own self-reported scores. Verified and mock scores stay. */
export const deleteTestScoreDefinition = {
  name: "profiles.delete-score",
  access: { kind: "authenticated" },
  input: scoreIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const result = await TestScoreModel.deleteOne({ _id: input.scoreId, userId: user.id, source: "self_reported" });
    if (result.deletedCount === 0) throw new AppError("NOT_FOUND", "Score not found.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof scoreIdSchema, { ok: true }>;

/** PROF-03: an Admin marks a score verified after checking the official report. */
export const verifyTestScoreDefinition = {
  name: "profiles.verify-score",
  access: { kind: "permission", permission: "profile:verify-scores" },
  input: scoreIdSchema,
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const before = await TestScoreModel.findById(input.scoreId).lean();
    if (!before || before.source === "mock") throw new AppError("NOT_FOUND", "Score not found.");
    await TestScoreModel.updateOne({ _id: input.scoreId }, { $set: { source: "verified", verifiedBy: ctx.user?.id ?? null, updatedAt: now } });
    await recordAudit({
      actor: actorOf(ctx.user),
      action: "profile.score_verified",
      targetType: "testScore",
      targetId: input.scoreId,
      meta: ctx.meta,
      before: { source: before.source },
      after: { source: "verified", userId: before.userId },
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof scoreIdSchema, { ok: true }>;

/** Used by the mock test engine: stores an estimated score marked "mock" (PROF-03). */
export async function recordMockScore(userId: string, exam: Exam, component: string, score: number, now: Date): Promise<void> {
  await TestScoreModel.updateOne(
    { userId, exam, component, source: "mock" },
    { $set: { score, takenOn: now.toISOString().slice(0, 10), updatedAt: now }, $setOnInsert: { verifiedBy: null, createdAt: now } },
    { upsert: true },
  );
}

// ─── Profile photo (PROF-01) ───────────────────────────────────────────────

const photoUploadSchema = z.object({ body: z.instanceof(Uint8Array) });

/** POST /api/v1/me/photo with the image as the body. Metadata is removed before storing. */
export const uploadPhotoDefinition = {
  name: "profiles.upload-photo",
  access: { kind: "authenticated" },
  input: photoUploadSchema,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    // AUTH-08, QA #5: no uploads until a parent or guardian approves an under-18 account.
    await assertGuardianConsent(user, ctx.deps);
    if (input.body.length > MAX_PHOTO_BYTES) throw new AppError("FILE_TOO_LARGE", "Photos can be up to 2 MB.");
    const type = detectImageType(input.body);
    if (!type) throw new AppError("VALIDATION_FAILED", "Use a JPEG, PNG or WebP image.", [{ field: "photo", code: "unsupported_type", message: "Use a JPEG, PNG or WebP image." }]);
    let clean: Uint8Array;
    try {
      clean = stripImageMetadata(input.body, type);
    } catch (error) {
      if (error instanceof InvalidImageError) throw new AppError("VALIDATION_FAILED", "This image file is damaged.");
      throw error;
    }
    const now = ctx.deps.clock.now();
    await ensureProfile(user.id, now);
    const fileId = await putFile(clean, { ownerId: user.id, kind: "profile-photo", contentType: IMAGE_MIME[type] }, `photo.${type}`);
    const before = await ProfileModel.findOneAndUpdate({ _id: user.id }, { $set: { photoFileId: fileId, updatedAt: now } }).lean();
    if (before?.photoFileId) await deleteFile(before.photoFileId);
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof photoUploadSchema, { ok: true }>;

const noInput = z.object({});

export const removePhotoDefinition = {
  name: "profiles.remove-photo",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const before = await ProfileModel.findOneAndUpdate({ _id: user.id }, { $set: { photoFileId: null, updatedAt: ctx.deps.clock.now() } }).lean();
    if (before?.photoFileId) await deleteFile(before.photoFileId);
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof noInput, { ok: true }>;

export type PhotoFile = { bytes: Uint8Array; contentType: string };

/** GET /api/v1/me/photo: the caller's own photo only. */
export const getPhotoDefinition = {
  name: "profiles.get-photo",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx): Promise<PhotoFile> => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const profile = await ProfileModel.findById(user.id, { photoFileId: 1 }).lean();
    const file = profile?.photoFileId ? await readFile(profile.photoFileId) : null;
    if (!file || file.ownerId !== user.id) throw new AppError("NOT_FOUND", "No photo.");
    return { bytes: file.bytes, contentType: file.contentType };
  },
} satisfies GuardDefinition<typeof noInput, PhotoFile>;
