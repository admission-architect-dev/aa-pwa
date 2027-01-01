import "server-only";

import { z } from "zod";

import { isAssignedMentor } from "@/features/document-vault/server/documents";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { BUDGET_CURRENCIES, GRADING_SYSTEMS, type GradingSystem } from "@/features/profiles/constants/profile.constants";
import { ProfileModel, TestScoreModel } from "@/features/profiles/server/profile.model";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { aiGatewayFor } from "@/lib/ai/gateway";
import { AiInvalidOutputError, AiUnavailableError } from "@/lib/ai/ai-errors";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { csvCell } from "@/lib/files/csv";
import { createTextPdf, type PdfLine } from "@/lib/files/pdf";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";
import { pakistanDate } from "@/lib/time/pakistan-date";

import {
  COUNTRY_NAMES,
  ENTRY_ROUTE_LABELS,
  ENTRY_ROUTES,
  type EntryRoute,
  FEE_CURRENCIES,
  type FeeCurrency,
  FEE_STALE_MONTHS,
  FIT_LABELS,
  LEVEL_LABELS,
  LEVELS,
  type Level,
  MAX_FAVOURITES,
  MAX_RESULTS,
  MAX_SEARCH_PAGE,
  MAX_SHORTLIST,
  MONTHS,
} from "../constants/university.constants";
import { hasNoTuitionFee, MISSING_FEE, NO_TUITION_FEE, noTuitionFeeText, semesterNote } from "../fee-text";
import { isGrounded } from "../grounding";
import { academicYear, countryCode, httpsUrl, isoDate, isUniversitySource, MAX_TUITION_MINOR, siteHost, webUrl } from "../schemas/catalogue.schema";
import { type Fit, type MatchCourse, matchCourses, type Rates, SUBJECT_KEYS, type SubjectKey, subjectsFor, titlePatterns, titleWordPatterns, titleWordsFor, toPercent, toPkr, type Weights } from "../matching";
import { bestRanking, copiesOf, syncCourseCopies } from "./course-copies";
import { CourseModel, type CourseRecord, FavouriteModel, ShortlistModel, type ShortlistRecord, UniversityModel, type UniversityRecord } from "./university.model";

type UniDeps = Pick<ServerDeps, "env" | "clock" | "email"> & { ai?: ServerDeps["ai"] };

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

const STUDENT_ROLES = new Set(["student", "parent"]);

// ─── Response shapes (UNI-03) ──────────────────────────────────────────────
// The student shape is built field by field (a whitelist). Internal notes,
// pathway providers, commission, partner status and the fee's source page and
// checked date (QA #36) exist only in StaffCourse.

export type StudentCourse = {
  courseId: string;
  universityName: string;
  country: string;
  city: string;
  courseName: string;
  level: Level;
  subject: SubjectKey | null;
  durationMonths: number;
  intakes: number[];
  /** null = the fee isn't known yet; checkCurrentFee is then true. */
  tuition: { amountMinor: number; currency: (typeof FEE_CURRENCIES)[number]; academicYear: string } | null;
  /** UNI-02: the fee is missing or hasn't been checked for 12 months (a flag only; the date stays with staff). */
  checkCurrentFee: boolean;
  englishIelts: number | null;
  englishNote: string;
  academicMinPercent: number | null;
  academicNote: string;
  deadline: string | null;
  /** R154: the deadline was before today in Pakistan. The last day itself still counts as open. */
  deadlinePassed: boolean;
  courseUrl: string;
  ranking: { source: string; year: number; rank: number } | null;
  entryRoute: EntryRoute | null;
  qualificationType: string | null;
  campus: string;
  features: string[];
};

export type SearchResult = StudentCourse & { fit: Fit; reasons: string[]; score: number };

export type StaffCourse = Omit<StudentCourse, "tuition"> & {
  tuition: (NonNullable<StudentCourse["tuition"]> & { sourceUrl: string; verifiedOn: string }) | null;
  active: boolean;
  internalNotes: string;
  externalIds: CourseRecord["externalIds"];
  /** Why an imported fee is held back from students (staff only). */
  feeReviewNote: string | null;
  universityId: string;
  universityInternal: UniversityRecord["internal"];
  updatedAt: string;
};

export function feeIsStale(verifiedOn: Date, now: Date): boolean {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - FEE_STALE_MONTHS);
  return verifiedOn.getTime() < cutoff.getTime();
}

export function toStudentCourse(course: CourseRecord, university: UniversityRecord | undefined, now: Date): StudentCourse {
  return {
    courseId: course._id,
    universityName: course.universityName,
    country: course.country,
    city: course.city,
    courseName: course.name,
    level: course.level,
    subject: course.subject,
    durationMonths: course.durationMonths,
    intakes: [...course.intakes],
    tuition: course.tuition
      ? {
          amountMinor: course.tuition.amountMinor,
          currency: course.tuition.currency,
          academicYear: course.tuition.academicYear,
        }
      : null,
    checkCurrentFee: course.tuition ? feeIsStale(course.tuition.verifiedOn, now) : true,
    englishIelts: course.english?.ielts ?? null,
    englishNote: course.english?.note ?? "",
    academicMinPercent: course.academic?.minPercent ?? null,
    academicNote: course.academic?.note ?? "",
    deadline: course.deadline,
    deadlinePassed: course.deadline ? course.deadline < pakistanDate(now) : false,
    courseUrl: course.courseUrl,
    ranking: bestRanking(university),
    entryRoute: course.entryRoute ?? null,
    qualificationType: course.qualificationType ?? null,
    campus: course.campus ?? "",
    features: [...(course.features ?? [])],
  };
}

export function toStaffCourse(course: CourseRecord, university: UniversityRecord | undefined, now: Date): StaffCourse {
  const student = toStudentCourse(course, university, now);
  return {
    ...student,
    tuition: student.tuition && course.tuition ? { ...student.tuition, sourceUrl: course.tuition.sourceUrl, verifiedOn: course.tuition.verifiedOn.toISOString().slice(0, 10) } : null,
    active: course.active,
    internalNotes: course.internalNotes,
    externalIds: { ukprn: course.externalIds?.ukprn ?? null, courseId: course.externalIds?.courseId ?? null, ucasCode: course.externalIds?.ucasCode ?? null },
    feeReviewNote: course.feeReviewNote ?? null,
    universityId: course.universityId,
    universityInternal: {
      notes: university?.internal?.notes ?? "",
      pathwayProvider: university?.internal?.pathwayProvider ?? null,
      commissionPercent: university?.internal?.commissionPercent ?? null,
      partner: university?.internal?.partner ?? false,
    },
    updatedAt: course.updatedAt.toISOString(),
  };
}

export async function universitiesById(ids: readonly string[]): Promise<Map<string, UniversityRecord>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const records = await UniversityModel.find({ _id: op({ $in: unique }) }).lean<UniversityRecord[]>();
  return new Map(records.map((record) => [record._id, record]));
}

export async function coursesById(ids: readonly string[]): Promise<Map<string, CourseRecord>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const records = await CourseModel.find({ _id: op({ $in: unique }) }).lean<CourseRecord[]>();
  return new Map(records.map((record) => [record._id, record]));
}

// ─── Catalogue (SRD 4.6 step 1, UNI-02) ────────────────────────────────────


export const universityInput = z.object({
  universityId: z.uuid().optional(),
  name: z.string().trim().min(2).max(200),
  country: countryCode,
  city: z.string().trim().max(100).default(""),
  website: webUrl.nullable().default(null),
  rankings: z.array(z.object({ source: z.string().trim().min(2).max(60), year: z.number().int().min(2000).max(2100), rank: z.number().int().min(1).max(5000) })).max(5).default([]),
  internal: z
    .object({
      notes: z.string().trim().max(2000).default(""),
      pathwayProvider: z.string().trim().max(120).nullable().default(null),
      commissionPercent: z.number().min(0).max(100).nullable().default(null),
      partner: z.boolean().default(false),
    })
    .default({ notes: "", pathwayProvider: null, commissionPercent: null, partner: false }),
  active: z.boolean().default(true),
});

async function assertConfiguredCountry(country: string): Promise<void> {
  const countries = (await getSettings())["uni.countries"];
  if (!countries.includes(country)) throw new AppError("VALIDATION_FAILED", "That country isn't in the finder's list.", [{ field: "country", code: "invalid_value", message: "Add the country in Settings first." }]);
}

export const saveUniversityDefinition = {
  name: "universities.save-university",
  access: { kind: "permission", permission: "university:manage" },
  input: universityInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await assertConfiguredCountry(input.country);
    const now = ctx.deps.clock.now();
    const { universityId, ...fields } = input;
    let id = universityId;
    if (id) {
      const before = await UniversityModel.findOneAndUpdate({ _id: id }, { $set: { ...fields, updatedAt: now, updatedBy: user.id } }).lean<UniversityRecord>();
      if (!before) throw new AppError("NOT_FOUND", "University not found.");
      // Courses carry copies of the name, place, active flag and best rank so search needs one query.
      await syncCourseCopies([id]);
      await recordAudit({ actor: actorOf(user), action: "universities.updated", targetType: "university", targetId: id, meta: ctx.meta, before: { name: before.name, internal: before.internal }, after: fields });
    } else {
      const [created] = await UniversityModel.create([{ ...fields, createdAt: now, updatedAt: now, updatedBy: user.id }]);
      if (!created) throw new Error("University not created");
      id = created._id;
      await recordAudit({ actor: actorOf(user), action: "universities.created", targetType: "university", targetId: id, meta: ctx.meta, after: fields });
    }
    return { universityId: id };
  },
} satisfies GuardDefinition<typeof universityInput, { universityId: string }>;

export const courseInput = z.object({
  courseId: z.uuid().optional(),
  universityId: z.uuid(),
  name: z.string().trim().min(2).max(200),
  level: z.enum(LEVELS),
  subject: z.enum(SUBJECT_KEYS),
  durationMonths: z.number().int().min(1).max(96),
  intakes: z
    .array(z.number().int().min(1).max(12))
    .max(12)
    .refine((months) => new Set(months).size === months.length, "Each month once"),
  /** null = fee not known yet: students see "check current fee". */
  tuition: z
    .object({
      amountMinor: z.number().int().min(0).max(MAX_TUITION_MINOR),
      currency: z.enum(FEE_CURRENCIES),
      academicYear,
      sourceUrl: httpsUrl,
      verifiedOn: isoDate,
    })
    .nullable(),
  english: z.object({ ielts: z.number().min(0).max(9).multipleOf(0.5).nullable().default(null), note: z.string().trim().max(300).default("") }).default({ ielts: null, note: "" }),
  academic: z.object({ minPercent: z.number().min(0).max(100).nullable().default(null), note: z.string().trim().max(300).default("") }).default({ minPercent: null, note: "" }),
  deadline: isoDate.nullable().default(null),
  courseUrl: webUrl,
  internalNotes: z.string().trim().max(2000).default(""),
  active: z.boolean().default(true),
  entryRoute: z.enum(ENTRY_ROUTES).nullable().default(null),
  qualificationType: z.string().trim().max(60).nullable().default(null),
  campus: z.string().trim().max(120).default(""),
  features: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
});

export const saveCourseDefinition = {
  name: "universities.save-course",
  access: { kind: "permission", permission: "university:manage" },
  input: courseInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const university = await UniversityModel.findById(input.universityId).lean<UniversityRecord>();
    if (!university) throw new AppError("NOT_FOUND", "University not found.");
    const now = ctx.deps.clock.now();
    let tuition: CourseRecord["tuition"] = null;
    if (input.tuition) {
      const verifiedOn = new Date(`${input.tuition.verifiedOn}T00:00:00Z`);
      if (Number.isNaN(verifiedOn.getTime()) || verifiedOn.getTime() > now.getTime()) {
        throw new AppError("VALIDATION_FAILED", "The verified date can't be in the future.", [{ field: "tuition.verifiedOn", code: "invalid_value", message: "Use the day you checked the fee." }]);
      }
      if (!isUniversitySource(input.tuition.sourceUrl, university.website)) {
        throw new AppError("VALIDATION_FAILED", "The fee source must be the university's own website.", [{ field: "tuition.sourceUrl", code: "invalid_value", message: `Use a page on ${siteHost(university.website)}.` }]);
      }
      tuition = { ...input.tuition, verifiedOn };
    }
    const { courseId, ...rest } = input;
    const fields = {
      ...rest,
      intakes: [...rest.intakes].sort((a, b) => a - b),
      tuition,
      // A fee entered by a person replaces the import's held-back note.
      ...(tuition ? { feeReviewNote: null } : {}),
      ...copiesOf(university),
      updatedAt: now,
      updatedBy: user.id,
    };
    let id = courseId;
    if (id) {
      const before = await CourseModel.findOneAndUpdate({ _id: id, universityId: input.universityId }, { $set: fields }).lean<CourseRecord>();
      if (!before) throw new AppError("NOT_FOUND", "Course not found.");
      await recordAudit({ actor: actorOf(user), action: "universities.course_updated", targetType: "course", targetId: id, meta: ctx.meta, before: { tuition: before.tuition, active: before.active }, after: { tuition: fields.tuition, active: fields.active } });
    } else {
      const [created] = await CourseModel.create([{ ...fields, createdAt: now }]);
      if (!created) throw new Error("Course not created");
      id = created._id;
      await recordAudit({ actor: actorOf(user), action: "universities.course_created", targetType: "course", targetId: id, meta: ctx.meta, after: { name: fields.name, tuition: fields.tuition } });
    }
    return { courseId: id };
  },
} satisfies GuardDefinition<typeof courseInput, { courseId: string }>;

export type UniversityListItem = { id: string; name: string; country: string; city: string; active: boolean; courses: number; staleFees: number; missingFees: number; partner: boolean };

export async function listUniversitiesForStaff(now: Date, q = ""): Promise<UniversityListItem[]> {
  const text = q.trim().slice(0, 100);
  const filter: Record<string, unknown> = {};
  if (text) filter.name = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const universities = await UniversityModel.find(filter).sort({ name: 1 }).limit(500).lean<UniversityRecord[]>();
  const courses = await CourseModel.find({ universityId: op({ $in: universities.map((university) => university._id) }) }, { universityId: 1, "tuition.verifiedOn": 1 }).lean<Pick<CourseRecord, "universityId" | "tuition">[]>();
  const byUniversity = new Map<string, Pick<CourseRecord, "universityId" | "tuition">[]>();
  for (const course of courses) byUniversity.set(course.universityId, [...(byUniversity.get(course.universityId) ?? []), course]);
  return universities.map((university) => {
    const own = byUniversity.get(university._id) ?? [];
    return {
      id: university._id,
      name: university.name,
      country: university.country,
      city: university.city,
      active: university.active,
      courses: own.length,
      staleFees: own.filter((course) => course.tuition?.verifiedOn && feeIsStale(course.tuition.verifiedOn, now)).length,
      missingFees: own.filter((course) => !course.tuition?.verifiedOn).length,
      partner: university.internal?.partner ?? false,
    };
  });
}

export async function getUniversityForStaff(universityId: string, now: Date): Promise<{ university: UniversityRecord; courses: StaffCourse[] } | null> {
  const university = await UniversityModel.findById(universityId).lean<UniversityRecord>();
  if (!university) return null;
  const courses = await CourseModel.find({ universityId }).sort({ name: 1 }).lean<CourseRecord[]>();
  return { university, courses: courses.map((course) => toStaffCourse(course, university, now)) };
}

export async function getCourseForStaff(courseId: string): Promise<CourseRecord | null> {
  return CourseModel.findById(courseId).lean<CourseRecord>();
}

export type StaleFeeRow = { courseId: string; universityId: string; universityName: string; courseName: string; verifiedOn: string; sourceUrl: string; active: boolean };

/** UNI-02: fees not verified in the last 12 months. */
export async function staleFeeReport(now: Date): Promise<StaleFeeRow[]> {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - FEE_STALE_MONTHS);
  const courses = await CourseModel.find({ "tuition.verifiedOn": op({ $lt: cutoff }) }).sort({ "tuition.verifiedOn": 1 }).limit(1000).lean<CourseRecord[]>();
  return courses.flatMap((course) =>
    course.tuition
      ? [
          {
            courseId: course._id,
            universityId: course.universityId,
            universityName: course.universityName,
            courseName: course.name,
            verifiedOn: course.tuition.verifiedOn.toISOString().slice(0, 10),
            sourceUrl: course.tuition.sourceUrl,
            active: course.active,
          },
        ]
      : [],
  );
}

// ─── Search (UNI-01) ───────────────────────────────────────────────────────

const GRADING_KEYS = Object.keys(GRADING_SYSTEMS) as [GradingSystem, ...GradingSystem[]];
const INTAKE_MONTH = { spring: 1, summer: 5, fall: 9 } as const;

export const searchInput = z.object({
  /** Fill anything left empty from the student's academic profile (SRD 4.6 step 2). */
  useProfile: z.boolean().default(false),
  countries: z.array(countryCode).max(20).default([]),
  level: z.enum(LEVELS).nullable().default(null),
  major: z.string().trim().max(120).default(""),
  subjects: z.array(z.enum(SUBJECT_KEYS)).max(5).default([]),
  grade: z
    .object({ system: z.enum(GRADING_KEYS), score: z.number() })
    .refine((grade) => grade.score >= GRADING_SYSTEMS[grade.system].min && grade.score <= GRADING_SYSTEMS[grade.system].max, { message: "That score is outside the grading scale", path: ["score"] })
    .nullable()
    .default(null),
  budget: z
    .object({ minMinor: z.number().int().min(0).max(1_000_000_000_00), maxMinor: z.number().int().min(0).max(1_000_000_000_00), currency: z.enum(BUDGET_CURRENCIES) })
    .refine((budget) => budget.minMinor <= budget.maxMinor, { message: "The minimum can't be more than the maximum", path: ["minMinor"] })
    .nullable()
    .default(null),
  ielts: z.number().min(0).max(9).multipleOf(0.5).nullable().default(null),
  intakeMonth: z.number().int().min(1).max(12).nullable().default(null),
  /** Only courses with one of these entry routes (empty = any), e.g. foundation routes for students not eligible for direct entry. */
  entryRoutes: z
    .array(z.enum(ENTRY_ROUTES))
    .max(ENTRY_ROUTES.length)
    .default([])
    .transform((routes) => [...new Set(routes)]),
  /** Results come 50 to a page, ranked across every match. */
  page: z.number().int().min(1).max(MAX_SEARCH_PAGE).default(1),
});
export type SearchInput = z.output<typeof searchInput>;

export type AppliedCriteria = {
  countries: string[];
  level: Level;
  subjects: SubjectKey[];
  percent: number | null;
  budget: SearchInput["budget"];
  ielts: number | null;
  intakeMonth: number | null;
  entryRoutes: EntryRoute[];
  /** The subject the student typed (titles containing it come first). */
  titleQuery: string;
  /** R157: words every title must contain, when the typed words aren't a known subject. */
  titleWords: string[];
  fromProfile: string[];
};

const unknownSubject = () =>
  new AppError("VALIDATION_FAILED", "We couldn't match that subject.", [{ field: "major", code: "invalid_value", message: "Try a broader word, like business, computing or engineering, or pick a subject." }]);

/** The typed words as a filter on course titles (escaped, so never read as a pattern). */
const titleFilter = (words: readonly string[]) => titleWordPatterns(words).map((pattern) => ({ name: op({ $regex: pattern, $options: "i" }) }));

async function criteriaFor(input: SearchInput, userId: string): Promise<AppliedCriteria> {
  const fromProfile: string[] = [];
  let { countries, level, budget, ielts, intakeMonth } = input;
  let subjects = [...new Set([...input.subjects, ...subjectsFor(input.major)])];
  let percent = input.grade ? toPercent(input.grade.score, input.grade.system) : null;
  if (input.useProfile) {
    const profile = await ProfileModel.findById(userId).lean();
    const academic = profile?.academic;
    if (academic) {
      if (countries.length === 0 && academic.targetCountries.length > 0) {
        countries = academic.targetCountries.map((country) => country.toUpperCase());
        fromProfile.push("countries");
      }
      if (!level && academic.targetLevel) {
        level = academic.targetLevel;
        fromProfile.push("level");
      }
      if (subjects.length === 0 && !input.major && academic.majors.length > 0) {
        subjects = [...new Set(academic.majors.flatMap(subjectsFor))];
        fromProfile.push("subjects");
      }
      if (percent === null && academic.grade) {
        percent = toPercent(academic.grade.score, academic.grade.system);
        fromProfile.push("grade");
      }
      if (!budget && academic.budget) {
        budget = { ...academic.budget };
        fromProfile.push("budget");
      }
      if (intakeMonth === null && academic.intake) {
        intakeMonth = INTAKE_MONTH[academic.intake.term];
        fromProfile.push("intake");
      }
    }
    if (ielts === null) {
      const score = await TestScoreModel.findOne({ userId, exam: "IELTS", component: "overall" }).sort({ takenOn: -1, createdAt: -1 }).lean();
      if (score) {
        ielts = score.score;
        fromProfile.push("ielts");
      }
    }
  }
  if (!level) throw new AppError("VALIDATION_FAILED", "Choose a study level.", [{ field: "level", code: "invalid_value", message: "Choose a study level." }]);
  // R157: words that aren't a known subject are looked for in course titles instead.
  const titleWords = input.major && subjects.length === 0 ? titleWordsFor(input.major) : [];
  if (input.major && subjects.length === 0 && titleWords.length === 0) throw unknownSubject();
  const allowed = (await getSettings())["uni.countries"];
  const unknown = countries.filter((country) => !allowed.includes(country));
  if (input.countries.some((country) => !allowed.includes(country))) {
    throw new AppError("VALIDATION_FAILED", "Pick countries from the list.", [{ field: "countries", code: "invalid_value", message: "Pick countries from the list." }]);
  }
  // Profile countries outside the configured list are simply ignored.
  countries = countries.filter((country) => !unknown.includes(country));
  return { countries, level, subjects, percent, budget, ielts, intakeMonth, entryRoutes: input.entryRoutes, titleQuery: input.major, titleWords, fromProfile };
}

export async function ratesAndWeights(): Promise<{ rates: Rates; weights: { academic: number; budget: number; ranking: number; intake: number } }> {
  const settings = await getSettings();
  return {
    rates: {
      PKR: 1,
      USD: settings["fx.pkrPerUsd"],
      GBP: settings["fx.pkrPerGbp"],
      EUR: settings["fx.pkrPerEur"],
      CAD: settings["fx.pkrPerCad"],
      AUD: settings["fx.pkrPerAud"],
      AED: settings["fx.pkrPerAed"],
      CHF: settings["fx.pkrPerChf"],
      SEK: settings["fx.pkrPerSek"],
      NOK: settings["fx.pkrPerNok"],
      DKK: settings["fx.pkrPerDkk"],
      PLN: settings["fx.pkrPerPln"],
      CZK: settings["fx.pkrPer100Czk"] / 100,
      HUF: settings["fx.pkrPer100Huf"] / 100,
      NZD: settings["fx.pkrPerNzd"],
      MYR: settings["fx.pkrPerMyr"],
      TRY: settings["fx.pkrPer100Try"] / 100,
    },
    weights: { academic: settings["uni.weightAcademic"], budget: settings["uni.weightBudget"], ranking: settings["uni.weightRanking"], intake: settings["uni.weightIntake"] },
  };
}

/** A page of results, ranked over every matching course (nothing is read up to a cap and cut). */
export type SearchPage = { results: SearchResult[]; total: number; page: number; pageSize: number };

/**
 * Courses saved before the university copies existed (universityActive / bestRank) are filled
 * in on the next search. Uses the search index, so it costs one quick lookup when nothing is missing.
 */
export async function healCourseCopies(): Promise<void> {
  const missing: string[] = await CourseModel.distinct("universityId", { active: true, universityActive: op({ $exists: false }) });
  if (missing.length > 0) await syncCourseCopies(missing);
}

const clamp = (value: unknown) => ({ $max: [0, { $min: [1, value] }] });

/**
 * The aggregation behind runSearch: the hard filters (UNI-01) as an indexed $match, then the
 * same weighted score as matchCourses (matching.ts), computed in MongoDB so every match is ranked.
 * Kept in step with matchCourses by a test that compares the two over thousands of courses.
 */
type ScoreCriteria = Pick<AppliedCriteria, "subjects" | "percent" | "intakeMonth"> & { budget: { currency: FeeCurrency; maxMinor: number | null } | null; titleQuery?: string };

/**
 * The score, title rule and fee in PKR as MongoDB expressions, shared by the finder search and the
 * "Find my right fit" results so both rank exactly like matchCourses (matching.ts).
 */
export function scoreParts(criteria: ScoreCriteria, rates: Rates, weights: Weights) {
  const budgetMax = criteria.budget && criteria.budget.maxMinor !== null ? toPkr(criteria.budget.maxMinor, criteria.budget.currency, rates) : null;
  const total = weights.academic + weights.budget + weights.ranking + weights.intake || 1;
  const feePkr = {
    $cond: [
      { $isNumber: "$tuition.amountMinor" },
      { $multiply: ["$tuition.amountMinor", { $switch: { branches: FEE_CURRENCIES.map((currency) => ({ case: { $eq: ["$tuition.currency", currency] }, then: rates[currency] })), default: null } }] },
      null,
    ],
  };
  const academic =
    criteria.percent === null ? 0.5 : { $cond: [{ $isNumber: "$academic.minPercent" }, clamp({ $add: [0.5, { $divide: [{ $subtract: [criteria.percent, "$academic.minPercent"] }, 40] }] }), 0.5] };
  // A budget of 0 is a real budget: only courses with no tuition fee fit it (and nothing is divided by 0).
  const inBudget = budgetMax === 0 ? 1 : clamp({ $add: [{ $subtract: [1, { $divide: ["$feePkr", budgetMax] }] }, 0.5] });
  const budget = budgetMax !== null ? { $cond: [{ $ne: ["$feePkr", null] }, inBudget, 0.5] } : 0.5;
  const ranking = { $cond: [{ $and: [{ $isNumber: "$bestRank" }, { $gt: ["$bestRank", 0] }] }, { $max: [0, { $subtract: [1, { $divide: [{ $log10: "$bestRank" }, 3] }] }] }, 0.3] };
  const intake = criteria.intakeMonth === null ? 0.5 : { $cond: [{ $in: [criteria.intakeMonth, { $ifNull: ["$intakes", []] }] }, 1, 0] };
  // Same title rule as matchCourses (titlePatterns): typed words, then a subject word, then the rest.
  const patterns = titlePatterns(criteria.titleQuery, criteria.subjects);
  const titleMatch = (regex: string | null) => (regex ? { $regexMatch: { input: "$name", regex, options: "i" } } : false);
  const titleTier = { $cond: [titleMatch(patterns.phrase), 2, { $cond: [titleMatch(patterns.keyword), 1, 0] }] };
  const raw = { $divide: [{ $add: [{ $multiply: [academic, weights.academic] }, { $multiply: [budget, weights.budget] }, { $multiply: [ranking, weights.ranking] }, { $multiply: [intake, weights.intake] }] }, total] };
  // Same rounding as matchCourses: Math.round(score * 10_000) / 10_000.
  const score = { $divide: [{ $floor: { $add: [{ $multiply: [raw, 10_000] }, 0.5] } }, 10_000] };
  return { budgetMax, feePkr, score, titleTier };
}

export function searchPipeline(criteria: Pick<AppliedCriteria, "countries" | "level" | "subjects" | "percent" | "budget" | "ielts" | "intakeMonth" | "entryRoutes"> & { titleQuery?: string; titleWords?: readonly string[] }, rates: Rates, weights: Weights, page: number, pageSize: number): object[] {
  const match: Record<string, unknown> = { active: true, universityActive: true, level: criteria.level };
  if (criteria.countries.length > 0) match.country = { $in: criteria.countries };
  if (criteria.subjects.length > 0) match.subject = { $in: criteria.subjects };
  if (criteria.entryRoutes.length > 0) match.entryRoute = { $in: criteria.entryRoutes };
  if (criteria.titleWords?.length) match.$and = titleFilter(criteria.titleWords);
  // An IELTS requirement above the student's score rules the course out; no stated requirement doesn't.
  if (criteria.ielts !== null) match.$or = [{ "english.ielts": null }, { "english.ielts": { $lte: criteria.ielts } }];
  const { budgetMax, feePkr, score, titleTier } = scoreParts(criteria, rates, weights);

  return [
    { $match: match },
    ...(budgetMax !== null ? [{ $addFields: { feePkr } }, { $match: { $or: [{ feePkr: null }, { feePkr: { $lte: budgetMax } }] } }] : []),
    { $project: { score, titleTier } },
    { $facet: { total: [{ $count: "n" }], page: [{ $sort: { titleTier: -1, score: -1, _id: 1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }] } },
  ];
}

export async function runSearch(criteria: AppliedCriteria, now: Date, page = 1): Promise<SearchPage> {
  await healCourseCopies();
  const { rates, weights } = await ratesAndWeights();
  const [facet] = await CourseModel.aggregate<{ total: { n: number }[]; page: { _id: string; score: number }[] }>(searchPipeline(criteria, rates, weights, page, MAX_RESULTS) as never);
  const ranked = facet?.page ?? [];
  const total = facet?.total[0]?.n ?? 0;
  const courses = await coursesById(ranked.map((item) => item._id));
  const universities = await universitiesById([...courses.values()].map((course) => course.universityId));
  // Reasons and fit for the page come from matchCourses itself, on the same records.
  const candidates: MatchCourse[] = [...courses.values()].map((course) => ({
    id: course._id,
    name: course.name,
    universityName: course.universityName,
    country: course.country,
    level: course.level,
    subject: course.subject,
    tuitionMinor: course.tuition?.amountMinor ?? null,
    currency: course.tuition?.currency ?? null,
    intakes: course.intakes,
    minIelts: course.english?.ielts ?? null,
    minPercent: course.academic?.minPercent ?? null,
    bestRank: course.bestRank ?? null,
  }));
  const explained = new Map(matchCourses(candidates, criteria, weights, rates, candidates.length).map((match) => [match.id, match]));
  const results = ranked.flatMap((item) => {
    const course = courses.get(item._id);
    const university = course ? universities.get(course.universityId) : undefined;
    const match = explained.get(item._id);
    // Belt and braces: a copy that hasn't caught up with an inactive course or university never shows.
    if (!course || !match || !visibleToStudents(course, university)) return [];
    const result: SearchResult = { ...toStudentCourse(course, university, now), fit: match.fit, reasons: match.reasons, score: item.score };
    return [result];
  });
  return { results, total, page, pageSize: MAX_RESULTS };
}

export const searchDefinition = {
  name: "universities.search",
  access: { kind: "authenticated" },
  input: searchInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const criteria = await criteriaFor(input, user.id);
    const found = await runSearch(criteria, ctx.deps.clock.now(), input.page);
    // R157: ask for another word only when no course has these words; otherwise the filters ruled them out.
    if (found.total === 0 && criteria.titleWords.length > 0 && !(await CourseModel.exists({ active: true, universityActive: true, $and: titleFilter(criteria.titleWords) }))) throw unknownSubject();
    return { criteria, ...found };
  },
} satisfies GuardDefinition<typeof searchInput, SearchPage & { criteria: AppliedCriteria }>;

// ─── AI explanation (UNI-05) ───────────────────────────────────────────────

const explanationSchema = z.object({ summary: z.string().max(4000), universitiesMentioned: z.array(z.string().max(200)).max(60) });
const explanationJsonSchema = {
  type: "object",
  properties: { summary: { type: "string" }, universitiesMentioned: { type: "array", items: { type: "string" } } },
  required: ["summary", "universitiesMentioned"],
  additionalProperties: false,
};
const EXPLAIN_TRIES = 3;
/**
 * R141: 700 was too few. The model reasons before it answers and that counts too, so a
 * 120–220 word summary plus the list of universities ran out and Groq refused it (400).
 */
export const EXPLAIN_MAX_TOKENS = 2000;
export const EXPLANATION_FALLBACK = "We couldn't write a summary for these results just now. The labels and reasons next to each course explain each match.";

export const EXPLANATION_SYSTEM_PROMPT = [
  "You explain a shortlist of university courses to a student from Pakistan on a study-abroad platform.",
  "Use ONLY the JSON records you are given. Never mention, suggest or compare any university, college or institution that is not in the records, even if asked.",
  "Explain in plain English, in 120–220 words: which courses are Reach, Target or Safe and why, how the fees compare, and anything to check (fee dates, English scores, intakes).",
  // QA #39: these courses have no grade comparison, so the summary must not give them a Reach / Target / Safe label.
  'When a record\'s fit is "Fit unknown", say its grades couldn\'t be compared, never call it Reach, Target or Safe, and suggest adding grades to the profile to see one.',
  "Don't promise admission. Don't invent fees, rankings or requirements.",
  "List in universitiesMentioned every university you name in the summary, spelled exactly as in the records.",
].join("\n");

/** The AI sees only these fields of the returned records: no student free text. Fit is "Fit unknown" when grades couldn't be compared (QA #39). */
export function explanationPayload(results: readonly SearchResult[]): string {
  return JSON.stringify(
    results.slice(0, 20).map((result) => ({
      university: result.universityName,
      course: result.courseName,
      country: COUNTRY_NAMES[result.country] ?? result.country,
      fit: FIT_LABELS[result.fit],
      reasons: result.reasons,
      yearlyTuition: !result.tuition ? "not confirmed yet" : hasNoTuitionFee(result.tuition) ? noTuitionFeeText(result.country) : `${(result.tuition.amountMinor / 100).toFixed(0)} ${result.tuition.currency}`,
      level: LEVEL_LABELS[result.level],
      entryRoute: result.entryRoute ? ENTRY_ROUTE_LABELS[result.entryRoute] : null,
      // QA #36: no fee source or checked date for the model to repeat; only whether to recheck.
      checkCurrentFee: result.checkCurrentFee,
      englishIelts: result.englishIelts,
      intakes: result.intakes.map((month) => MONTHS[month - 1]),
    })),
  );
}

export const explainDefinition = {
  name: "universities.explain",
  access: { kind: "authenticated" },
  input: searchInput,
  rateLimit: { limit: 10, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const criteria = await criteriaFor(input, user.id);
    const { results } = await runSearch(criteria, ctx.deps.clock.now(), input.page);
    if (results.length === 0) return { summary: "No courses matched these choices, so there's nothing to explain yet. Try widening the budget or adding countries.", grounded: true };
    const allowed = [...new Set(results.slice(0, 20).map((result) => result.universityName))];
    const ai = aiGatewayFor(ctx.deps);
    for (let attempt = 1; attempt <= EXPLAIN_TRIES; attempt += 1) {
      let reply: z.output<typeof explanationSchema>;
      try {
        reply = await ai.completeJson({
          system: EXPLANATION_SYSTEM_PROMPT,
          user: explanationPayload(results),
          schema: explanationSchema,
          jsonSchema: explanationJsonSchema,
          maxTokens: EXPLAIN_MAX_TOKENS,
          requestId: `uni-explain-${user.id}-${attempt}`,
          userId: user.id,
        });
      } catch (error) {
        // QA 17 Dec: a reply in the wrong shape is worth another try; say why in the logs either way (no content logged).
        const reason = error instanceof AiInvalidOutputError ? (error.code ? `invalid_output (${error.code})` : "invalid_output") : error instanceof AiUnavailableError ? error.message : "unexpected";
        console.error(JSON.stringify({ level: "error", event: "uni.explanation_failed", attempt, reason }));
        if (error instanceof AiInvalidOutputError) continue;
        throw new AppError("DEPENDENCY_UNAVAILABLE", "The summary isn't available right now. Please try again later.");
      }
      if (isGrounded(reply.summary, reply.universitiesMentioned, allowed)) return { summary: reply.summary.trim(), grounded: true };
      console.warn(JSON.stringify({ level: "warn", event: "uni.explanation_rejected", attempt }));
    }
    return { summary: EXPLANATION_FALLBACK, grounded: false };
  },
} satisfies GuardDefinition<typeof searchInput, { summary: string; grounded: boolean }>;

// ─── Favourites (UNI-04) ───────────────────────────────────────────────────

const courseIdInput = z.object({ courseId: z.uuid() });

export const addFavouriteDefinition = {
  name: "universities.favourite-add",
  access: { kind: "authenticated" },
  input: courseIdInput,
  rateLimit: { limit: 200, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!STUDENT_ROLES.has(user.role)) throw new AppError("FORBIDDEN", "Only students save favourites.");
    if (await FavouriteModel.exists({ userId: user.id, courseId: input.courseId })) return { ok: true as const };
    if (!(await CourseModel.exists({ _id: input.courseId, active: true }))) throw new AppError("NOT_FOUND", "Course not found.");
    if ((await FavouriteModel.countDocuments({ userId: user.id })) >= MAX_FAVOURITES) {
      throw new AppError("BUSINESS_RULE_VIOLATION", `You can save up to ${MAX_FAVOURITES} courses. Remove one to add another.`);
    }
    try {
      await FavouriteModel.create([{ userId: user.id, courseId: input.courseId, createdAt: ctx.deps.clock.now() }]);
    } catch (error) {
      // A double click saved it already (unique index).
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    }
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof courseIdInput, { ok: true }>;

export const removeFavouriteDefinition = {
  name: "universities.favourite-remove",
  access: { kind: "authenticated" },
  input: courseIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await FavouriteModel.deleteOne({ userId: user.id, courseId: input.courseId });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof courseIdInput, { ok: true }>;

export async function favouriteIds(userId: string): Promise<string[]> {
  return (await FavouriteModel.find({ userId }, { courseId: 1 }).sort({ createdAt: -1 }).lean()).map((favourite) => favourite.courseId);
}

/** Students never see a course that is inactive, or whose university is inactive. */
export function visibleToStudents(course: CourseRecord, university: UniversityRecord | undefined): boolean {
  return course.active && university?.active === true;
}

/** A student's favourites; inactive courses are left out. Staff pass toStaffCourse to see fee sources (QA #36). */
export async function listFavourites<T = StudentCourse>(
  userId: string,
  now: Date,
  shape: (course: CourseRecord, university: UniversityRecord | undefined, now: Date) => T = toStudentCourse as never,
): Promise<T[]> {
  const ids = await favouriteIds(userId);
  const courses = await coursesById(ids);
  const universities = await universitiesById([...courses.values()].map((course) => course.universityId));
  return ids.flatMap((id) => {
    const course = courses.get(id);
    const university = course ? universities.get(course.universityId) : undefined;
    return course && visibleToStudents(course, university) ? [shape(course, university, now)] : [];
  });
}

// ─── Shortlists (UNI-04) ───────────────────────────────────────────────────

/** Who may build a student's shortlist: staff with the permission, or a mentor assigned to them. */
export async function canManageShortlist(user: SessionUser, studentId: string): Promise<boolean> {
  if (user.permissions.has("shortlist:manage")) return true;
  return user.role === "mentor" && (await isAssignedMentor(user.id, studentId));
}

export type ShortlistEntry<T> = { course: T; comment: string; addedAt: string };

async function shortlistEntries<T>(studentId: string, shape: (course: CourseRecord, university: UniversityRecord | undefined) => T, onlyVisible: boolean): Promise<ShortlistEntry<T>[]> {
  const shortlist = await ShortlistModel.findById(studentId).lean<ShortlistRecord>();
  if (!shortlist) return [];
  const courses = await coursesById(shortlist.items.map((item) => item.courseId));
  const universities = await universitiesById([...courses.values()].map((course) => course.universityId));
  return shortlist.items.flatMap((item) => {
    const course = courses.get(item.courseId);
    if (!course) return [];
    const university = universities.get(course.universityId);
    if (onlyVisible && !visibleToStudents(course, university)) return [];
    return [{ course: shape(course, university), comment: item.comment, addedAt: item.addedAt.toISOString() }];
  });
}

/** The student's own view (whitelisted fields only); inactive courses are left out. */
export function studentShortlist(studentId: string, now: Date): Promise<ShortlistEntry<StudentCourse>[]> {
  return shortlistEntries(studentId, (course, university) => toStudentCourse(course, university, now), true);
}

/** A counsellor's view (inactive courses included, so they can be removed); the caller must have checked canManageShortlist. */
export function staffShortlist(studentId: string, now: Date): Promise<ShortlistEntry<StaffCourse>[]> {
  return shortlistEntries(studentId, (course, university) => toStaffCourse(course, university, now), false);
}

const shortlistItemInput = z.object({ studentId: z.string().trim().min(1).max(64), courseId: z.uuid(), comment: z.string().trim().max(1000).default("") });

async function tellStudentAboutShortlist(studentId: string, deps: UniDeps): Promise<void> {
  const count = (await ShortlistModel.findById(studentId, { items: 1 }).lean<Pick<ShortlistRecord, "items">>())?.items.length ?? 0;
  const result = await notify(studentId, "uni.shortlist_updated", { count: String(count) }, deps);
  await sendQueuedEmails(result.deliveryIds, deps);
}

export const saveShortlistItemDefinition = {
  name: "universities.shortlist-save",
  access: { kind: "authenticated" },
  input: shortlistItemInput,
  rateLimit: { limit: 300, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!(await canManageShortlist(user, input.studentId))) throw new AppError("FORBIDDEN", "You can't edit this student's shortlist.");
    if (!(await CourseModel.exists({ _id: input.courseId }))) throw new AppError("NOT_FOUND", "Course not found.");
    const now = ctx.deps.clock.now();
    const updated = await ShortlistModel.updateOne(
      { _id: input.studentId, "items.courseId": input.courseId },
      { $set: { "items.$.comment": input.comment, updatedAt: now, updatedBy: user.id } },
    );
    if (updated.matchedCount === 0) {
      const added = await ShortlistModel.updateOne(
        { _id: input.studentId, [`items.${MAX_SHORTLIST - 1}`]: op({ $exists: false }), "items.courseId": op({ $ne: input.courseId }) },
        { $push: { items: { courseId: input.courseId, comment: input.comment, addedBy: user.id, addedAt: now } }, $set: { updatedAt: now, updatedBy: user.id }, $setOnInsert: { createdAt: now } },
        { upsert: true },
      ).catch((error: unknown) => {
        // Upsert hit an existing, full shortlist (duplicate _id).
        if (error instanceof Error && "code" in error && error.code === 11000) return null;
        throw error;
      });
      if (!added) throw new AppError("BUSINESS_RULE_VIOLATION", `A shortlist can hold up to ${MAX_SHORTLIST} courses.`);
    }
    await recordAudit({ actor: actorOf(user), action: "universities.shortlist_saved", targetType: "user", targetId: input.studentId, meta: ctx.meta, after: { courseId: input.courseId, comment: input.comment } });
    const deps = ctx.deps;
    ctx.defer(() => tellStudentAboutShortlist(input.studentId, deps));
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof shortlistItemInput, { ok: true }>;

const shortlistRemoveInput = z.object({ studentId: z.string().trim().min(1).max(64), courseId: z.uuid() });

export const removeShortlistItemDefinition = {
  name: "universities.shortlist-remove",
  access: { kind: "authenticated" },
  input: shortlistRemoveInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!(await canManageShortlist(user, input.studentId))) throw new AppError("FORBIDDEN", "You can't edit this student's shortlist.");
    await ShortlistModel.updateOne({ _id: input.studentId }, { $pull: { items: { courseId: input.courseId } }, $set: { updatedAt: ctx.deps.clock.now(), updatedBy: user.id } });
    await recordAudit({ actor: actorOf(user), action: "universities.shortlist_removed", targetType: "user", targetId: input.studentId, meta: ctx.meta, before: { courseId: input.courseId } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof shortlistRemoveInput, { ok: true }>;

// ─── Export (UNI-04: generated on the server) ──────────────────────────────

const exportInput = z.object({ studentId: z.string().trim().min(1).max(64).optional(), format: z.enum(["csv", "pdf"]).default("csv") });
export type ShortlistFile = { filename: string; contentType: string; body: string | Uint8Array };

function money(minor: number, currency: string): string {
  return `${(minor / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })} ${currency}`;
}

export const exportShortlistDefinition = {
  name: "universities.shortlist-export",
  access: { kind: "authenticated" },
  input: exportInput,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const studentId = input.studentId ?? user.id;
    if (studentId !== user.id && !(await canManageShortlist(user, studentId))) throw new AppError("FORBIDDEN", "You can't export this shortlist.");
    const now = ctx.deps.clock.now();
    // QA #36: fee sources and checked dates are for staff (shortlist:manage) only.
    // Students, parents and assigned mentors get the student version.
    const staff = user.permissions.has("shortlist:manage");
    const entries: ShortlistEntry<StudentCourse | StaffCourse>[] = staff ? await staffShortlist(studentId, now) : await studentShortlist(studentId, now);
    const feeSource = (course: StudentCourse | StaffCourse) => (course.tuition && "sourceUrl" in course.tuition ? course.tuition : null);
    await recordAudit({ actor: actorOf(user), action: "data.exported", targetType: "shortlist", targetId: studentId, meta: ctx.meta, after: { format: input.format, rows: entries.length } });
    const day = now.toISOString().slice(0, 10);
    if (input.format === "csv") {
      const header = ["University", "Course", "Country", "Level", "Yearly tuition", "Currency", "Academic year", ...(staff ? ["Fee source", "Fee checked on"] : []), "Check current fee", "IELTS", "Intakes", "Deadline", "Course page", "Counsellor comment"];
      const rows = entries.map(({ course, comment }) => {
        const source = feeSource(course);
        const free = hasNoTuitionFee(course.tuition);
        return [
          course.universityName,
          course.courseName,
          COUNTRY_NAMES[course.country] ?? course.country,
          LEVEL_LABELS[course.level],
          // Words, not 0.00 or a blank cell, so a free course and an unknown fee can't be confused.
          !course.tuition ? MISSING_FEE : free ? noTuitionFeeText(course.country) : (course.tuition.amountMinor / 100).toFixed(2),
          free ? "" : (course.tuition?.currency ?? ""),
          course.tuition?.academicYear ?? "",
          ...(staff ? [source?.sourceUrl ?? "", source?.verifiedOn ?? ""] : []),
          course.checkCurrentFee ? "yes" : "no",
          course.englishIelts ?? "",
          course.intakes.map((month) => MONTHS[month - 1]).join(" "),
          course.deadline ?? "",
          course.courseUrl,
          comment,
        ];
      });
      const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
      // A byte-order mark so Excel reads the file as UTF-8.
      return { filename: `shortlist-${day}.csv`, contentType: "text/csv; charset=utf-8", body: `﻿${csv}` };
    }
    const lines: PdfLine[] = [{ text: "University shortlist", size: 18, bold: true }, { text: `Admission Architect · ${day}`, size: 10 }];
    if (entries.length === 0) lines.push({ text: "No courses on the shortlist yet.", gapBefore: 12 });
    for (const { course, comment } of entries) {
      const source = feeSource(course);
      const free = hasNoTuitionFee(course.tuition);
      const contribution = semesterNote(course.country, free);
      lines.push({ text: `${course.universityName}: ${course.courseName}`, bold: true, gapBefore: 14 });
      lines.push({ text: `${COUNTRY_NAMES[course.country] ?? course.country} · ${LEVEL_LABELS[course.level]} · ${course.durationMonths} months` });
      lines.push({
        text: course.tuition
          ? `${free ? NO_TUITION_FEE : `Tuition ${money(course.tuition.amountMinor, course.tuition.currency)} a year`} (${course.tuition.academicYear})${source ? `, checked ${source.verifiedOn}` : ""}${course.checkCurrentFee ? " · check current fee" : ""}`
          : `${MISSING_FEE} on the course page`,
      });
      if (contribution) lines.push({ text: contribution });
      if (source) lines.push({ text: `Fee source: ${source.sourceUrl}`, size: 9 });
      if (course.englishIelts !== null) lines.push({ text: `IELTS ${course.englishIelts}` });
      if (comment) lines.push({ text: `Counsellor: ${comment}` });
    }
    return { filename: `shortlist-${day}.pdf`, contentType: "application/pdf", body: createTextPdf(lines, "University shortlist") };
  },
} satisfies GuardDefinition<typeof exportInput, ShortlistFile>;

