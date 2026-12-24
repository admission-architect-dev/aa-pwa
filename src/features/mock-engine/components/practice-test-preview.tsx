import { StatusPill } from "@/components/ui/status-pill";

import { ORIGINS } from "../constants/engine.constants";
import type { PracticeTestPreview as Preview } from "../server/practice-tests";
import { DataTable } from "./data-table";
import { PublishPracticeTestButton } from "./practice-test-upload";

const STATUS = {
  draft: { tone: "neutral", label: "Draft", note: "Students can't see it." },
  live: { tone: "success", label: "Published", note: "Students can take it now. If you unpublish it, anyone who has started can still finish and see their result." },
  retired: { tone: "neutral", label: "Unpublished", note: "New students can't start it. Anyone who had started can still finish and see their result." },
} as const;

/** The whole test with its answers, for the Admin who decides whether to publish it. */
export function PracticeTestPreview({ test }: { test: Preview }) {
  const status = STATUS[test.status];
  const stimuli = new Map(test.stimuli.map((stimulus) => [stimulus._id, stimulus]));
  return (
    <div className="mt-4 flex flex-col gap-10">
      <section aria-label="Status" className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface p-5">
        <div className="max-w-2xl">
          <div className="flex flex-wrap gap-2"><StatusPill tone={status.tone}>{status.label}</StatusPill><StatusPill tone="warning" className="whitespace-normal!">{ORIGINS.ai_unreviewed}</StatusPill></div>
          <p className="mt-2 text-ink-muted">{status.note}</p>
        </div>
        <PublishPracticeTestButton formId={test.id} live={test.status === "live"} />
      </section>
      {test.sections.map((section) => (
        <section key={section.key} aria-labelledby={`preview-${section.key}`}>
          <h2 id={`preview-${section.key}`} className="text-xl font-bold tracking-tight">{section.title}: {section.minutes} minutes</h2>
          <ol className="mt-4 flex flex-col gap-3">
            {section.questions.map((question, index) => {
              const stimulus = question.stimulusId && question.stimulusId !== section.questions[index - 1]?.stimulusId ? stimuli.get(question.stimulusId) : undefined;
              return (
                <li key={question._id} className="flex flex-col gap-3">
                  {stimulus?.kind === "passage" ? (
                    <details className="rounded-card border border-line bg-surface p-4">
                      <summary className="cursor-pointer font-bold">Passage: {stimulus.title}</summary>
                      {stimulus.text.split(/\n\s*\n/).map((paragraph, position) => <p key={position} className="mt-3 leading-7">{paragraph}</p>)}
                    </details>
                  ) : null}
                  <div className="rounded-card border border-line bg-surface p-4">
                    <p className="font-medium whitespace-pre-line">
                      <span className="mr-2 font-bold">{section.key === "writing" ? `Task ${question.number}` : question.count > 1 ? `${question.number}–${question.number + question.count - 1}` : question.number}</span>
                      {question.stem}
                    </p>
                    {stimulus?.table ? <DataTable title={stimulus.title} table={stimulus.table} /> : null}
                    {question.options.length > 0 ? <ul className="mt-2 list-disc pl-5 text-ink-muted">{question.options.map((option) => <li key={option}>{option}</li>)}</ul> : null}
                    {question.type === "matching" ? (
                      <ul className="mt-2">{question.prompts.map((prompt, position) => <li key={prompt}>{question.number + position} {prompt}: <strong>{question.answer[position]}</strong></li>)}</ul>
                    ) : question.type === "essay" ? null : (
                      <p className="mt-2">Answer: <strong>{question.answer.join(" / ")}</strong></p>
                    )}
                    {question.explanation ? <p className="mt-1 text-ink-muted">{question.explanation}</p> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <section aria-labelledby="preview-speaking">
        <h2 id="preview-speaking" className="text-xl font-bold tracking-tight">Speaking: 11 to 14 minutes</h2>
        <ol className="mt-4 flex flex-col gap-3">
          {test.speaking.map((part, index) => (
            <li key={index} className="rounded-card border border-line bg-surface p-4">
              <h3 className="font-bold">Part {part.part}: {part.topic}</h3>
              <ul className="mt-2 list-disc pl-5">{part.questions.map((question) => <li key={question}>{question}</li>)}</ul>
              {part.points.length > 0 ? <><p className="mt-2 text-sm">You should say:</p><ul className="list-disc pl-5 text-sm">{part.points.map((point) => <li key={point}>{point}</li>)}</ul></> : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
