import { officialPractice, studyPlan } from "../content";
import type { ExamSlug } from "../exams";

/** One exam's week-by-week plan, on its public page and under its results. */
export function StudyPlan({ slug }: { slug: ExamSlug }) {
  const plan = studyPlan(slug);
  return (
    <section aria-labelledby="study-plan">
      <h2 id="study-plan" className="text-2xl font-bold tracking-tight">{plan.title}</h2>
      <p className="mt-2 text-ink-muted">{plan.rhythm}</p>
      <ol className="mt-5 grid gap-3 md:grid-cols-2">
        {plan.weeks.map((week, index) => (
          <li key={week.title} className="flex gap-4 rounded-card border border-line bg-surface p-4">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand">{index + 1}</span>
            <div>
              <h3 className="font-bold"><span className="sr-only">Week {index + 1}: </span>{week.title}</h3>
              <p className="mt-1">{week.what}</p>
              <p className="mt-2 text-sm text-ink-muted"><strong>Goal:</strong> {week.goal}</p>
            </div>
          </li>
        ))}
      </ol>
      <h3 className="mt-6 font-bold">Make it fit you</h3>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">{plan.adjust.map((line) => <li key={line}>{line}</li>)}</ul>
    </section>
  );
}

/** The exam maker's own free practice. Opens in a new tab. */
export function OfficialPracticeLink({ slug, className }: { slug: ExamSlug; className?: string }) {
  const { label, href } = officialPractice(slug);
  return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{label}<span className="sr-only"> (opens in a new tab)</span></a>;
}
