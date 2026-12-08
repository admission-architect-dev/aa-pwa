import { pakistanDate } from "./pakistan-date";

/**
 * Whole years between `dateOfBirth` (YYYY-MM-DD) and `today`, counted on Pakistan calendar dates
 * (R124 / A5 follow-up): a birthday starts at midnight in Pakistan, not at 05:00 when the UTC date turns.
 */
export function ageOn(dateOfBirth: string, today: Date): number {
  const [year, month, day] = dateOfBirth.split("-").map(Number) as [number, number, number];
  const [nowYear, nowMonth, nowDay] = pakistanDate(today).split("-").map(Number) as [number, number, number];
  let age = nowYear - year;
  const beforeBirthday = nowMonth < month || (nowMonth === month && nowDay < day);
  if (beforeBirthday) age -= 1;
  return age;
}
