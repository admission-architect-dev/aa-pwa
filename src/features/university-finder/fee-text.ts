/**
 * How a course's yearly tuition is written for students, in one place. A confirmed fee of 0 is a real
 * fee ("No tuition fee"); null means we don't know it yet. The two must never be mixed up.
 */
type Tuition = { amountMinor: number };

export const NO_TUITION_FEE = "No tuition fee";
export const MISSING_FEE = "Fee not listed yet: check current fee";
export const SEMESTER_CONTRIBUTION = "You still pay a semester contribution to the university.";

export function hasNoTuitionFee(tuition: Tuition | null): boolean {
  return tuition !== null && tuition.amountMinor === 0;
}

/** German universities charge a semester contribution even when tuition is free. */
export function semesterNote(country: string, free: boolean): string | null {
  return free && country === "DE" ? SEMESTER_CONTRIBUTION : null;
}

/** The whole message on one line, for the exports and the AI summary's facts. */
export function noTuitionFeeText(country: string): string {
  return [NO_TUITION_FEE, semesterNote(country, true)].filter(Boolean).join(". ");
}
