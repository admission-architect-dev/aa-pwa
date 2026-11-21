import { MOCK_ITEM_TYPES, type MockItemType } from "../constants/mock.constants";
import type { AttemptScore } from "../utils/score";

export const TYPE_LABELS: Readonly<Record<MockItemType, string>> = {
  true_false_not_given: "True, False or Not Given",
  single_choice: "Multiple choice",
  gap_fill: "Complete the sentence",
};

/** The score only: no answers, and no band (decision 3, MOCK-06). */
export function SampleScore({ score }: { score: AttemptScore }) {
  return (
    <section aria-labelledby="sample-score">
      <h1 id="sample-score" className="text-5xl font-bold tracking-tight text-balance sm:text-6xl">
        {score.correct} of {score.total}
      </h1>
      <p className="mt-2 text-lg text-ink-muted">questions correct</p>
      <dl className="mt-8 max-w-md divide-y divide-line border-y border-line">
        {MOCK_ITEM_TYPES.filter((type) => score.byType[type].total > 0).map((type) => (
          <div key={type} className="flex items-baseline justify-between gap-4 py-3">
            <dt>{TYPE_LABELS[type]}</dt>
            <dd className="font-semibold tabular-nums">
              {score.byType[type].correct} of {score.byType[type].total}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-prose text-sm text-ink-muted">This is a practice score from a short sample. It is not an official IELTS result.</p>
    </section>
  );
}
