import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { OfficialPracticeLink, StudyPlan } from "@/features/practice-tests/components/study-plan";
import { slugOf } from "@/features/practice-tests/content";
import { isTutorSection, tutorHref } from "@/features/test-prep-tutor/constants/tutor.constants";

import type { BetaResult, ResultView } from "../server/grading";
import { AnswerReview } from "./answer-review";

/** Skills under this share are the ones to practise first. */
const WEAK = 0.7;
const MOST_WEAK = 3;

function Essays({ result, ielts }: { result: ResultView; ielts: boolean }) {
  if (result.essays.length === 0) return null;
  return (
    <section aria-labelledby="writing">
      <h2 id="writing" className="text-2xl font-bold tracking-tight">{ielts ? "Writing" : "Your essay"}: AI estimate (beta)</h2>
      <p className="mt-1 text-ink-muted">Marked by AI, not a teacher. It isn&apos;t an official score.</p>
      {result.essays.map((essay, index) => {
        const empty = essay.words === 0;
        const waiting = essay.waiting === "limit";
        return (
          <article key={index} className="mt-4 rounded-card border border-line bg-surface p-4">
            <h3 className="font-bold">
              {ielts ? `Task ${index + 1}: ` : ""}
              {empty ? "You left this empty" : waiting ? "Saved, but not marked yet" : essay.score !== null ? `Estimated ${ielts ? "band" : "score"} ${essay.score}` : essay.status === "needs_review" ? "Saved, but we couldn't give an estimate" : "Being marked"}
            </h3>
            {ielts ? null : <p className="mt-1">{essay.stem}</p>}
            <p className="text-sm text-ink-muted">{essay.words} words</p>
            {empty ? null : waiting ? (
              <p className="mt-2 rounded-lg bg-brand-soft px-4 py-3">We&apos;ve reached our limit for AI marking for now. Your essay is saved, and we&apos;ll mark it as soon as we can. You don&apos;t need to do anything.</p>
            ) : essay.status === "needs_review" ? (
              <p className="mt-2 rounded-lg bg-brand-soft px-4 py-3">The AI couldn&apos;t mark this one. Your essay is saved, and our team can look at it.</p>
            ) : essay.score === null ? (
              <p role="status" className="mt-2 rounded-lg bg-brand-soft px-4 py-3">This usually takes a few minutes. We&apos;ll let you know when it&apos;s ready.</p>
            ) : null}
            {!empty && essay.criteria.length > 0 ? (
              <dl className="mt-3 flex flex-col gap-2">
                {essay.criteria.map((criterion) => (
                  <div key={criterion.name}>
                    <dt className="font-semibold">{criterion.name}: {criterion.score}</dt>
                    <dd className="text-ink-muted">{criterion.feedback}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {empty ? null : (
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer content-center font-semibold">Read what you wrote</summary>
                <p className="whitespace-pre-wrap">{essay.text}</p>
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}

/** A practice test's results: marks for each part and skill, AI estimates for essays, every answer explained, then the study plan. */
export function PracticeTestResults({ result, beta }: { result: ResultView; beta: BetaResult }) {
  const ielts = beta.exam === "IELTS";
  const slug = slugOf(beta.exam);
  const weakest = beta.skills.filter((skill) => skill.score / skill.outOf < WEAK).slice(0, MOST_WEAK);
  return (
    <div className="mt-3 flex flex-col gap-12">
      <div>
        {beta.label ? <p className="mb-5"><StatusPill tone="warning" className="whitespace-normal!">{beta.label}</StatusPill></p> : null}
        <ul aria-label="Marks for each part" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {beta.sections.map((section) => (
            <li key={section.key} className="rounded-card border border-line bg-surface p-4">
              <p className="font-semibold">{section.title}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{section.score} <span className="text-lg text-ink-muted">out of {section.outOf}</span></p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-ink-muted">These are marks for this practice test, not an official score. A short practice test can&apos;t predict your real score.</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="practise-first">
          <h2 id="practise-first" className="text-2xl font-bold tracking-tight">Practise these first</h2>
          {weakest.length === 0 ? (
            <p className="mt-3">You got at least 70% in every skill. Try a full official practice test next.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-3">
              {weakest.map((skill) => (
                <li key={`${skill.section}:${skill.skill}`} className="rounded-card border border-line bg-surface p-4">
                  <p><strong>{skill.skill}</strong>: {skill.score} out of {skill.outOf}</p>
                  {isTutorSection(beta.exam, skill.section) ? <Link href={tutorHref(beta.exam, skill.section)} className="inline-flex min-h-11 items-center font-semibold">Practise this with the AI tutor</Link> : null}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4">Official practice: <OfficialPracticeLink slug={slug} className="font-semibold" /></p>
        </section>
        <section aria-labelledby="skills">
          <h2 id="skills" className="text-2xl font-bold tracking-tight">Your skills</h2>
          <p className="mt-1 text-ink-muted">Weakest first.</p>
          <ul className="mt-3 flex flex-col gap-3">
            {beta.skills.map((skill) => (
              <li key={`${skill.section}:${skill.skill}`}>
                <div className="flex justify-between gap-4"><span>{skill.skill}</span><strong className="whitespace-nowrap tabular-nums">{skill.score} out of {skill.outOf}</strong></div>
                <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className={skill.score / skill.outOf < WEAK ? "h-full bg-accent" : "h-full bg-brand"} style={{ width: `${(skill.score / skill.outOf) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Essays result={result} ielts={ielts} />

      {beta.hasSpeaking ? (
        <section aria-labelledby="speaking">
          <h2 id="speaking" className="text-2xl font-bold tracking-tight">Speaking</h2>
          <p className="mt-1 text-ink-muted">Take the Speaking part, or see your result, on the test&apos;s page. For more practice, use Speaking practice.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href={`/mock-tests/${beta.formId}`} className={buttonClassName({ variant: "secondary" })}>Go to the test&apos;s page</Link>
            <Link href="/speaking" className={buttonClassName({ variant: "secondary" })}>Open Speaking practice</Link>
          </div>
        </section>
      ) : null}

      <AnswerReview attemptId={result.attemptId} sections={beta.sections} />
      <StudyPlan slug={slug} />
    </div>
  );
}
