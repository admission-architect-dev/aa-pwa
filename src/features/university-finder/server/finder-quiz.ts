import "server-only";

import { z } from "zod";

import {
  type FinderQuizRecord,
  MAX_QUIZ_PRIORITIES,
  MAX_QUIZ_RESULT_LENGTH,
  QUIZ_BUDGET_BANDS,
  QUIZ_ENGLISH_TESTS,
  QUIZ_INTERESTS,
  QUIZ_PRIORITIES,
  QUIZ_QUALIFICATIONS,
  QUIZ_SCHOLARSHIP_NEEDS,
  QUIZ_STARTS,
} from "@/features/profiles/constants/finder-quiz.constants";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { canManageShortlist } from "./universities";

const keys = <T extends Record<string, string>>(choices: T) => Object.keys(choices) as [keyof T & string, ...(keyof T & string)[]];

/** Every answer is optional while the quiz is in progress; `complete: true` checks the required ones. */
export const quizAnswersSchema = z.object({
  qualification: z.enum(keys(QUIZ_QUALIFICATIONS)).nullable().default(null),
  result: z
    .string()
    .trim()
    .max(MAX_QUIZ_RESULT_LENGTH, `Keep your result under ${MAX_QUIZ_RESULT_LENGTH} characters`)
    .transform((text) => text || null)
    .nullable()
    .default(null),
  interests: z.array(z.enum(keys(QUIZ_INTERESTS))).max(Object.keys(QUIZ_INTERESTS).length).default([]),
  budgetBand: z.enum(keys(QUIZ_BUDGET_BANDS)).nullable().default(null),
  scholarshipNeed: z.enum(keys(QUIZ_SCHOLARSHIP_NEEDS)).nullable().default(null),
  englishTest: z.enum(keys(QUIZ_ENGLISH_TESTS)).nullable().default(null),
  anyCountry: z.boolean().default(false),
  countries: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use two-letter country codes")).max(60).default([]),
  priorities: z.array(z.enum(keys(QUIZ_PRIORITIES))).max(MAX_QUIZ_PRIORITIES, `Pick up to ${MAX_QUIZ_PRIORITIES} priorities`).default([]),
  preferredStart: z.enum(keys(QUIZ_STARTS)).nullable().default(null),
});
export type QuizAnswers = z.output<typeof quizAnswersSchema>;

const saveQuizInput = z.object({ answers: quizAnswersSchema, complete: z.boolean().default(false) });

/** What the screens get: the answers plus whether (and when) the quiz was finished. */
export type FinderQuizView = QuizAnswers & { completedAt: string | null };

function toView(quiz: FinderQuizRecord | null | undefined): FinderQuizView | null {
  if (!quiz) return null;
  return {
    qualification: quiz.qualification,
    result: quiz.result,
    interests: quiz.interests,
    budgetBand: quiz.budgetBand,
    scholarshipNeed: quiz.scholarshipNeed,
    englishTest: quiz.englishTest,
    anyCountry: quiz.anyCountry,
    countries: quiz.countries,
    priorities: quiz.priorities,
    preferredStart: quiz.preferredStart,
    completedAt: quiz.completedAt ? quiz.completedAt.toISOString() : null,
  };
}

const signedIn = (user: SessionUser | null): SessionUser => {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
};

/** Checks the answers that make a finished quiz, and the country list against the finder's countries. */
async function checkAnswers(answers: QuizAnswers, complete: boolean): Promise<QuizAnswers> {
  const issues: { field: string; code: string; message: string }[] = [];
  const allowed = (await getSettings())["uni.countries"];
  const countries = [...new Set(answers.countries)];
  if (countries.some((country) => !allowed.includes(country))) issues.push({ field: "countries", code: "invalid_value", message: "Pick countries from the list." });
  if (answers.anyCountry && countries.length > 0) issues.push({ field: "countries", code: "invalid_value", message: "Choose \"Any\" or pick countries, not both." });
  const interests = [...new Set(answers.interests)];
  if (interests.includes("not_sure") && interests.length > 1) issues.push({ field: "interests", code: "invalid_value", message: "Choose \"Not sure\" or pick subjects, not both." });
  const priorities = [...new Set(answers.priorities)];
  if (complete) {
    const required: [keyof QuizAnswers, boolean, string][] = [
      ["qualification", answers.qualification !== null, "Choose your current qualification."],
      ["interests", interests.length > 0, "Pick at least one interest, or \"Not sure\"."],
      ["budgetBand", answers.budgetBand !== null, "Choose a budget, or \"Don't know\"."],
      ["scholarshipNeed", answers.scholarshipNeed !== null, "Say whether you need a scholarship."],
      ["englishTest", answers.englishTest !== null, "Tell us about your English test."],
      ["countries", answers.anyCountry || countries.length > 0, "Pick countries, or \"Any\"."],
      ["preferredStart", answers.preferredStart !== null, "Choose when you'd like to start."],
    ];
    for (const [field, ok, message] of required) if (!ok) issues.push({ field, code: "invalid_value", message });
  }
  if (issues.length > 0) throw new AppError("VALIDATION_FAILED", "Some answers need another look.", issues);
  return { ...answers, countries, interests, priorities };
}

/** The student's own quiz, or null before they start it (and on profiles saved before the quiz existed). */
export const getFinderQuizDefinition = {
  name: "finder.quiz-get",
  access: { kind: "authenticated" },
  input: z.object({}),
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    const profile = await ProfileModel.findById(user.id, { finderQuiz: 1 }).lean();
    return { quiz: toView(profile?.finderQuiz) };
  },
} satisfies GuardDefinition<z.ZodObject<Record<string, never>>, { quiz: FinderQuizView | null }>;

/**
 * Saves the student's answers ("Edit my answers" uses the same call). `complete: true` checks the
 * required answers and stamps completedAt from the app clock the first time; later edits keep it.
 */
export const saveFinderQuizDefinition = {
  name: "finder.quiz-save",
  access: { kind: "authenticated" },
  input: saveQuizInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const answers = await checkAnswers(input.answers, input.complete);
    const existing = await ProfileModel.findById(user.id, { finderQuiz: 1 }).lean();
    const completedAt = existing?.finderQuiz?.completedAt ?? (input.complete ? now : null);
    const quiz: FinderQuizRecord = { ...answers, completedAt, updatedAt: now };
    await ProfileModel.updateOne(
      { _id: user.id },
      { $set: { finderQuiz: quiz, updatedAt: now }, $setOnInsert: { language: "en", academic: { currentLevel: null, institution: null, grade: null, targetLevel: null, targetCountries: [], majors: [], intake: null, budget: null }, createdAt: now } },
      { upsert: true },
    );
    return { quiz: toView(quiz)! };
  },
} satisfies GuardDefinition<typeof saveQuizInput, { quiz: FinderQuizView }>;

const studentQuizInput = z.object({ studentId: z.uuid() });

/** Staff (shortlist:manage) and the student's assigned mentor see the answers on the student's profile. */
export const studentFinderQuizDefinition = {
  name: "finder.quiz-for-student",
  access: { kind: "authenticated" },
  input: studentQuizInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!(await canManageShortlist(user, input.studentId))) throw new AppError("FORBIDDEN", "You can't see this student's answers.");
    const profile = await ProfileModel.findById(input.studentId, { finderQuiz: 1 }).lean();
    return { quiz: toView(profile?.finderQuiz) };
  },
} satisfies GuardDefinition<typeof studentQuizInput, { quiz: FinderQuizView | null }>;
