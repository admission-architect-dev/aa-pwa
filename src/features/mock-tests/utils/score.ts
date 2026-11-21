import { MOCK_ITEM_TYPES, type MockItemType } from "../constants/mock.constants";

export type ScorableItem = { id: string; type: MockItemType; accepted: readonly string[] };
export type TypeScore = { correct: number; total: number };
export type AttemptScore = { correct: number; total: number; byType: Record<MockItemType, TypeScore> };

/** MOCK-05: case-insensitive and whitespace-normalised. */
export function normaliseAnswer(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function isCorrect(item: ScorableItem, answer: string | undefined): boolean {
  if (answer === undefined) return false;
  const given = normaliseAnswer(answer);
  return given !== "" && item.accepted.some((accepted) => normaliseAnswer(accepted) === given);
}

/** Pure, so every scoring rule can be tested without a database. */
export function scoreAttempt(items: readonly ScorableItem[], answers: Readonly<Record<string, string>>): AttemptScore {
  const byType = Object.fromEntries(MOCK_ITEM_TYPES.map((type) => [type, { correct: 0, total: 0 }])) as Record<MockItemType, TypeScore>;
  let correct = 0;
  for (const item of items) {
    const answer = Object.hasOwn(answers, item.id) ? answers[item.id] : undefined;
    byType[item.type].total += 1;
    if (isCorrect(item, answer)) {
      byType[item.type].correct += 1;
      correct += 1;
    }
  }
  return { correct, total: items.length, byType };
}
