/** The words on the "Your right-fit courses" screen. The server sends structured data (fit-reasons.ts, cost-guide.ts). */
import { ENTRY_ROUTE_LABELS } from "./constants/university.constants";
import type { FitReason, ReasonResult } from "./fit-reasons";
import { percentFromResult } from "./quiz-to-search";
import type { QuizAnswers } from "./server/finder-quiz";
import type { RightFitCounts, RightFitFilters, RightFitGroup } from "./server/right-fit";

const LAKH = 100_000;
const CRORE = 100 * LAKH;
const plain = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** "PKR 52 lakh", "PKR 1.2 crore". */
export function lakhs(pkr: number): string {
  if (pkr >= CRORE) return `PKR ${plain(pkr / CRORE)} crore`;
  return pkr >= LAKH ? `PKR ${plain(pkr / LAKH)} lakh` : `PKR ${plain(pkr)}`;
}

export const REASON_ICONS: Record<ReasonResult, string> = { met: "✔", close: "⚠", missing: "⚠", not_met: "✖", unknown: "?", feature: "＋" };

/** One reason in words. A missing course value is always said to be missing: never a guessed number. */
export function reasonText(reason: FitReason): string {
  switch (reason.type) {
    case "grades": {
      const { studentPercent, minimumPercent } = reason.values;
      switch (reason.result) {
        case "met":
          return `Your ${studentPercent}% meets the ${minimumPercent}% this course asks for`;
        case "close":
          return `Your ${studentPercent}% is just under the ${minimumPercent}% this course asks for`;
        case "not_met":
          return `Your ${studentPercent}% is below the ${minimumPercent}% this course asks for`;
        case "missing":
          return `This course asks for ${minimumPercent}%. We need a percentage from you to compare`;
        case "unknown":
          return "We don't have this course's entry grades yet";
      }
      break;
    }
    case "budget":
      // R145: tuition only. Never say the fee is inside the budget on its own.
      if (reason.result === "met" && reason.values.feePkr === 0) return "No tuition fee to pay (living costs not included)";
      if (reason.result === "met") return "Tuition fits your budget (living costs not included)";
      return reason.result === "not_met" ? "Tuition alone is above your budget" : "We don't have this course's fee yet";
    case "english": {
      const { requiredIelts, studentIelts } = reason.values;
      if (reason.result === "met") return `Your IELTS ${studentIelts} meets the ${requiredIelts} this course asks for`;
      if (reason.result === "not_met") return `Your IELTS ${studentIelts} is below the ${requiredIelts} this course asks for`;
      return reason.result === "missing" ? `This course asks for IELTS ${requiredIelts}. You haven't added a score yet` : "We don't have this course's IELTS requirement yet";
    }
    case "placement_year":
      return "Offers a placement year";
    case "foundation_route":
      return ENTRY_ROUTE_LABELS[reason.values.entryRoute];
  }
}

/** "Why this fits you" only when every reason is met or a course feature; otherwise a heading that promises nothing. */
export function reasonsHeading(reasons: readonly Pick<FitReason, "result">[]): string {
  return reasons.every(({ result }) => result === "met" || result === "feature") ? "Why this fits you" : "How you match";
}

/** Open "Can't rate yet" first when it's the only tab with courses. */
export function openingGroup(counts: Pick<RightFitCounts, "rated" | "unrated">): RightFitGroup {
  return counts.rated === 0 && counts.unrated > 0 ? "unrated" : "rated";
}

export const NO_PERCENTAGE_TEXT = "Safe, Target and Reach ratings need a percentage, and we don't have one for you yet. You can still explore every course below.";
export const MISSING_DETAILS_TEXT = "We're still missing some details for these courses, so we can't rate them just yet. You can still explore every one below.";

/**
 * Why nothing is rated, or null when something is (or when the filters could be the reason).
 * Without a percentage nothing can ever be rated, so that is said whatever the filters are.
 */
export function noRatingsText(counts: Pick<RightFitCounts, "rated" | "unrated">, result: string | null, filtered: boolean): string | null {
  if (openingGroup(counts) !== "unrated") return null;
  if (percentFromResult(result) === null) return NO_PERCENTAGE_TEXT;
  return filtered ? null : MISSING_DETAILS_TEXT;
}

/** The placement year priority filters on the server and can't be switched off from the filters. */
export function placementYearIsOn(answers: Pick<QuizAnswers, "priorities">): boolean {
  return answers.priorities.includes("placement_year");
}

export type EmptyResults = { text: string; clearCity: boolean; clearFilters: boolean; otherGroup: boolean; editAnswers: boolean };

/** What to say, and which ways out to offer, when a tab has no courses. */
export function emptyResults(group: RightFitGroup, counts: Pick<RightFitCounts, "rated" | "unrated">, filters: RightFitFilters): EmptyResults {
  const filtered = hasFilters(filters);
  const city = filters.city;
  const elsewhere = group === "rated" ? counts.unrated : counts.rated;
  const ways = { clearCity: Boolean(city), clearFilters: filtered, otherGroup: elsewhere > 0, editAnswers: !filtered };
  if (elsewhere === 0) {
    // With other filters on, the city's spelling may not be the reason.
    if (city && hasFilters({ ...filters, city: undefined })) return { ...ways, text: `No courses in “${city}” match your other filters. Clear the city, or clear all the filters.` };
    if (city) return { ...ways, text: `We couldn't find any matching courses in “${city}”. Check the city name, or clear it to see every city.` };
    return { ...ways, text: filtered ? "No courses match these filters. Clear them to see all your courses again." : "No courses match your answers yet. Try a bigger budget, more countries or more subjects." };
  }
  if (group === "unrated") return { ...ways, text: "Nothing here: we could rate every course that matches." };
  if (!filtered) return { ...ways, text: "No rated courses yet." };
  return { ...ways, text: city ? `No rated courses in “${city}” match your filters.` : "No rated courses match these filters." };
}

export function hasFilters(filters: RightFitFilters): boolean {
  return Object.values(filters).some((value) => value !== undefined);
}

// ─── Filter form ───────────────────────────────────────────────────────────

/** What the filter form holds: text until it's applied. */
export type FilterDraft = { city: string; maxYears: string; placementYear: boolean; foundationYear: "" | "yes" | "no"; feeMin: string; feeMax: string; fit: "" | "safe" | "target" | "reach" };
export const EMPTY_DRAFT: FilterDraft = { city: "", maxYears: "", placementYear: false, foundationYear: "", feeMin: "", feeMax: "", fit: "" };

/** Whole rupees from "6,000,000" or "6000000"; null when it isn't an amount. */
function rupees(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  return /^\d{1,9}$/.test(digits) ? Number(digits) : null;
}

export function filtersFromDraft(draft: FilterDraft): { filters: RightFitFilters; errors: { feeMin?: string; feeMax?: string } } {
  const errors: { feeMin?: string; feeMax?: string } = {};
  const filters: RightFitFilters = {};
  if (draft.city.trim()) filters.city = draft.city.trim();
  if (draft.maxYears) filters.maxYears = Number(draft.maxYears);
  if (draft.placementYear) filters.placementYear = true;
  if (draft.foundationYear) filters.foundationYear = draft.foundationYear === "yes";
  if (draft.fit) filters.fit = draft.fit;
  for (const [field, key] of [["feeMin", "feeMinPkr"], ["feeMax", "feeMaxPkr"]] as const) {
    if (!draft[field].trim()) continue;
    const amount = rupees(draft[field]);
    if (amount === null) errors[field] = "Enter an amount in rupees, for example 6,000,000";
    else filters[key] = amount;
  }
  if (filters.feeMinPkr !== undefined && filters.feeMaxPkr !== undefined && filters.feeMinPkr > filters.feeMaxPkr) errors.feeMax = "This should be more than the lowest fee";
  return { filters, errors };
}
