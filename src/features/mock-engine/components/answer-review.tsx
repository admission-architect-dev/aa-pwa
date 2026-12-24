"use client";

import { useState } from "react";

import type { BetaResult, ReviewGroup, ReviewPart } from "../server/grading";
import { BarChart } from "./bar-chart";
import { DataTable } from "./data-table";

const MARKS = {
  right: { text: "✓ Correct", tone: "text-success" },
  half: { text: "½ Close: half a mark", tone: "text-warning" },
  wrong: { text: "✗ Not correct", tone: "text-danger" },
  none: { text: "✗ No answer", tone: "text-danger" },
} as const satisfies Record<ReviewPart["mark"], { text: string; tone: string }>;

/** The recording and its script, or the text and data, that a group of questions used. */
function Source({ attemptId, source }: { attemptId: string; source: NonNullable<ReviewGroup["source"]> }) {
  if (source.recording) {
    return (
      <div className="rounded-card border border-line bg-surface p-4">
        <h4 className="font-bold">{source.title}</h4>
        <audio controls preload="none" src={`/api/v1/mock/replay?attemptId=${attemptId}&stimulusId=${source.id}`} aria-label={`Recording for ${source.title}`} className="mt-3 w-full" />
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Read the script</summary>
          {source.recording.filter((line) => line.seconds === null).map((line, index) => <p key={index} className="mt-2"><strong>{line.speaker}:</strong> {line.text}</p>)}
        </details>
      </div>
    );
  }
  return (
    <details className="rounded-card border border-line bg-surface px-4 py-2">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{source.title ? `Show: ${source.title}` : source.chart ? "Show the chart" : source.table ? "Show the table" : "Show the text"}</summary>
      {source.paragraphs.map((paragraph, index) => <p key={index} className="mt-3 leading-7 whitespace-pre-line">{paragraph}</p>)}
      {source.table ? <DataTable title={source.title} table={source.table} /> : null}
      {source.chart ? <BarChart chart={source.chart} /> : null}
    </details>
  );
}

/** Every question with the student's answer, the right one and why. */
export function AnswerReview({ attemptId, sections }: { attemptId: string; sections: BetaResult["sections"] }) {
  const [mistakesOnly, setMistakesOnly] = useState(false);
  return (
    <section aria-labelledby="review">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 id="review" className="text-2xl font-bold tracking-tight">Answers explained</h2>
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" checked={mistakesOnly} onChange={(event) => setMistakesOnly(event.target.checked)} /> Show only my mistakes</label>
      </div>
      {sections.map((section) => (
        <div key={section.key} className="mt-6">
          <h3 className="text-xl font-bold">{section.title}</h3>
          {section.groups.map((group, index) => {
            const questions = mistakesOnly ? group.questions.filter((question) => question.parts.some((part) => part.mark !== "right")) : group.questions;
            if (questions.length === 0) return null;
            return (
              <div key={index} className="mt-3 flex flex-col gap-3">
                {group.source ? <Source attemptId={attemptId} source={group.source} /> : null}
                <ul className="flex flex-col gap-3">
                  {questions.map((question) => (
                    <li key={question.numbers} className="rounded-card border border-line bg-surface p-4">
                      <p className="font-medium whitespace-pre-line"><span className="mr-2 font-bold">{question.numbers}</span>{question.stem}</p>
                      <ul className="mt-2 flex flex-col gap-1">
                        {question.parts.map((part) => (
                          <li key={part.number}>
                            {part.prompt ? <span className="font-semibold">{part.number} {part.prompt}: </span> : null}
                            <span className={`font-semibold ${MARKS[part.mark].tone}`}>{MARKS[part.mark].text}</span>
                            {part.yours ? <> · You: <strong>{part.yours}</strong></> : null}
                            {part.mark === "right" ? null : <> · Answer: <strong>{part.correct}</strong></>}
                          </li>
                        ))}
                      </ul>
                      {question.explanation ? <p className="mt-2 text-ink-muted">{question.explanation}</p> : null}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
