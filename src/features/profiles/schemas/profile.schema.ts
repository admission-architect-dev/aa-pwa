import { z } from "zod";

import { countryCodeSchema, personNameSchema } from "@/lib/validation/common";

import {
  BUDGET_CURRENCIES,
  CURRENT_LEVELS,
  EXAM_KEYS,
  GRADING_SYSTEMS,
  INTAKE_TERMS,
  INTAKE_YEARS_AHEAD,
  LANGUAGES,
  MAX_MAJORS,
  MAX_TARGET_COUNTRIES,
  scoreProblem,
  TARGET_LEVELS,
} from "../constants/profile.constants";

const keysOf = <T extends Record<string, unknown>>(record: T) => Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];

/** Blank text becomes null, so a cleared field is stored as "not given". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((value) => (value === "" ? null : value))
    .nullable();

/** IANA time zone, e.g. "Asia/Karachi" (PROF-01). */
export const timeZoneSchema = z
  .string()
  .trim()
  .max(64)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return zone.includes("/") || zone === "UTC";
    } catch {
      return false;
    }
  }, "Choose a valid time zone");

/** E.164, e.g. +923001234567. Spaces and dashes are removed first. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "Use the international format, e.g. +923001234567"));

export const personalDetailsSchema = z.object({
  name: personNameSchema,
  phone: z.union([z.literal("").transform(() => null), phoneSchema]).nullable(),
  countryCode: countryCodeSchema,
  city: optionalText(80),
  timeZone: z.union([z.literal("").transform(() => null), timeZoneSchema]).nullable(),
  language: z.enum(keysOf(LANGUAGES)),
});
export type PersonalDetailsInput = z.output<typeof personalDetailsSchema>;

export function academicProfileSchema(now: Date) {
  const thisYear = now.getUTCFullYear();
  return z
    .object({
      currentLevel: z.enum(keysOf(CURRENT_LEVELS)).nullable(),
      institution: optionalText(150),
      grade: z
        .object({ system: z.enum(keysOf(GRADING_SYSTEMS)), score: z.coerce.number() })
        .nullable()
        .superRefine((grade, ctx) => {
          if (!grade) return;
          const range = GRADING_SYSTEMS[grade.system];
          if (grade.score < range.min || grade.score > range.max) {
            ctx.addIssue({ code: "custom", path: ["score"], message: `Must be between ${range.min} and ${range.max} for ${range.label}` });
          }
        }),
      targetLevel: z.enum(keysOf(TARGET_LEVELS)).nullable(),
      targetCountries: z.array(countryCodeSchema).max(MAX_TARGET_COUNTRIES, `Choose up to ${MAX_TARGET_COUNTRIES} countries`),
      majors: z
        .array(z.string().trim().min(2, "Enter a subject").max(80))
        .max(MAX_MAJORS, `Choose up to ${MAX_MAJORS} subjects`),
      intake: z
        .object({
          term: z.enum(keysOf(INTAKE_TERMS)),
          year: z.coerce
            .number()
            .int()
            .min(thisYear, `Choose ${thisYear} or later`)
            .max(thisYear + INTAKE_YEARS_AHEAD, `Choose ${thisYear + INTAKE_YEARS_AHEAD} or earlier`),
        })
        .nullable(),
      budget: z
        .object({
          currency: z.enum(BUDGET_CURRENCIES),
          /** Whole currency units per year (stored as minor units). */
          min: z.coerce.number().int().min(0).max(1_000_000_000),
          max: z.coerce.number().int().min(0).max(1_000_000_000),
        })
        .nullable()
        .superRefine((budget, ctx) => {
          if (budget && budget.min > budget.max) ctx.addIssue({ code: "custom", path: ["min"], message: "The lowest budget can't be more than the highest" });
        }),
    })
    .superRefine((value, ctx) => {
      if (new Set(value.targetCountries).size !== value.targetCountries.length) {
        ctx.addIssue({ code: "custom", path: ["targetCountries"], message: "Each country only once" });
      }
    });
}
export type AcademicProfileInput = z.output<ReturnType<typeof academicProfileSchema>>;

/** PROF-02/03: a student's own score. There is no `source` field: it is always self_reported. */
export const testScoreSchema = z
  .object({
    exam: z.enum(EXAM_KEYS),
    component: z.string().trim().min(1).max(40).regex(/^[a-z_]+$/),
    score: z.coerce.number().finite(),
    takenOn: z.iso.date().nullable(),
  })
  .superRefine((value, ctx) => {
    const problem = scoreProblem(value.exam, value.component, value.score);
    if (problem) ctx.addIssue({ code: "custom", path: ["score"], message: problem });
  });
export type TestScoreInput = z.output<typeof testScoreSchema>;
