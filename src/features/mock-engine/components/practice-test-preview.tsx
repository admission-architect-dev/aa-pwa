import { StatusPill } from "@/components/ui/status-pill";

import { CHECK_LABELS } from "../constants/engine.constants";
import type { StimulusRecord } from "../server/engine.model";
import type { PracticeTestPreview as Preview } from "../server/practice-tests";
import { BarChart } from "./bar-chart";
import { DataTable } from "./data-table";
import { PracticeTestCheck } from "./practice-test-check";
import { AddRecordings, PublishPracticeTestButton } from "./practice-test-upload";

const STATUS = {
  draft: { tone: "neutral", label: "Draft", note: "Students can't see it." },
  live: { tone: "success", label: "Published", note: "Students can take it now. If you unpublish it, anyone who has started can still finish and see their result." },
  retired: { tone: "neutral", label: "Unpublished", note: "New students can't start it. Anyone who had started can still finish and see their result." },
} as const;

type PreviewQuestion = Preview["sections"][number]["questions"][number];

/** The recording with its script, or the text and data, above the questions that use it. */
function Source({ stimulus }: { stimulus: StimulusRecord }) {
  if (stimulus.kind === "audio") {
    return (
      <div className="rounded-card border border-line bg-surface p-4">
        <h3 className="font-bold">{stimulus.title}</h3>
        <p className="mt-1">{stimulus.intro}</p>
        <p className="mt-1 text-sm break-all text-ink-muted">{stimulus.audioName}: {stimulus.audioFileId ? "added" : "still needed"}</p>
        {stimulus.audioFileId ? <audio controls preload="none" src={`/api/v1/mock/practice-audio?stimulusId=${stimulus._id}`} aria-label={`Recording for ${stimulus.title}`} className="mt-3 w-full" /> : null}
        <details className="mt-3">
          <summary className="cursor-pointer font-semibold">Script</summary>
          {stimulus.script.map((line, index) => (line.seconds === null ? <p key={index} className="mt-2"><strong>{line.speaker}:</strong> {line.text}</p> : <p key={index} className="mt-2 text-ink-muted">{line.seconds} seconds of silence</p>))}
        </details>
      </div>
    );
  }
  const paragraphs = stimulus.text.split(/\n\s*\n/).filter(Boolean);
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      {paragraphs.length > 0 ? (
        <details open={stimulus.kind === "data"}>
          <summary className="cursor-pointer font-bold">{stimulus.kind === "passage" && stimulus.title ? `Passage: ${stimulus.title}` : "Text for these questions"}</summary>
          {paragraphs.map((paragraph, index) => <p key={index} className="mt-3 leading-7 whitespace-pre-line">{paragraph}</p>)}
        </details>
      ) : null}
      {stimulus.table ? <DataTable title={stimulus.title} table={stimulus.table} /> : null}
      {stimulus.chart ? <BarChart chart={stimulus.chart} /> : null}
    </div>
  );
}

function Answer({ question }: { question: PreviewQuestion }) {
  if (question.type === "essay") return null;
  if (question.type === "blanks") {
    return (
      <ul className="mt-2 flex flex-col gap-1">
        {question.prompts.map((prompt, index) => <li key={prompt}>{prompt}: <strong>{question.answer[index]}</strong> <span className="text-ink-muted">(from {question.rowOptions[index]?.join(" / ")})</span></li>)}
      </ul>
    );
  }
  if (question.type === "matching" && question.count > 1) return <ul className="mt-2">{question.prompts.map((prompt, position) => <li key={prompt}>{question.number + position} {prompt}: <strong>{question.answer[position]}</strong></li>)}</ul>;
  return <p className="mt-2">Answer: <strong>{question.answer.join(question.type === "multiple_choice" ? " and " : " / ")}</strong></p>;
}

/** The whole test with its answers, for the Admin who decides whether to publish it. */
export function PracticeTestPreview({ test }: { test: Preview }) {
  const status = STATUS[test.status];
  const stimuli = new Map(test.stimuli.map((stimulus) => [stimulus._id, stimulus]));
  return (
    <div className="mt-4 flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <section aria-label="Status" className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface p-5">
          <div className="max-w-2xl">
            <div className="flex flex-wrap gap-2">
              <StatusPill tone={status.tone}>{status.label}</StatusPill>
              <StatusPill tone={test.check ? "success" : "warning"} className="whitespace-normal!">{test.check ? CHECK_LABELS.checked : CHECK_LABELS.unchecked}</StatusPill>
            </div>
            <p className="mt-2 text-ink-muted">{status.note} {test.free ? "It's free, one attempt each." : `Only students with access to ${test.exam} tests can take it, one attempt each.`}</p>
          </div>
          <PublishPracticeTestButton formId={test.id} live={test.status === "live"} blocked={test.status !== "live" && test.missingAudio.length > 0} />
        </section>
        {test.missingAudio.length > 0 ? <AddRecordings formId={test.id} missing={test.missingAudio} /> : null}
        <PracticeTestCheck formId={test.id} check={test.check} />
      </div>
      {test.sections.map((section) => (
        <section key={section.key} aria-labelledby={`preview-${section.key}`}>
          <h2 id={`preview-${section.key}`} className="text-xl font-bold tracking-tight">{section.title}: {section.minutes} minutes</h2>
          <ol className="mt-4 flex flex-col gap-3">
            {section.questions.map((question, index) => {
              const stimulus = question.stimulusId && question.stimulusId !== section.questions[index - 1]?.stimulusId ? stimuli.get(question.stimulusId) : undefined;
              const label = question.type === "essay" ? (section.questions.length > 1 ? `Task ${question.number}` : "Essay") : question.count > 1 ? `${question.number}–${question.number + question.count - 1}` : question.number;
              return (
                <li key={question._id} className="flex flex-col gap-3">
                  {stimulus && question.type !== "essay" ? <Source stimulus={stimulus} /> : null}
                  {question.heading ? <p className="mt-2 font-semibold whitespace-pre-line">{question.heading}</p> : null}
                  <div className="rounded-card border border-line bg-surface p-4">
                    <p className="font-medium whitespace-pre-line"><span className="mr-2 font-bold">{label}</span>{question.stem}</p>
                    {question.type === "essay" && stimulus?.table ? <DataTable title={stimulus.title} table={stimulus.table} /> : null}
                    {question.options.length > 0 ? <ul className="mt-2 list-disc pl-5 text-ink-muted">{question.options.map((option) => <li key={option}>{option}</li>)}</ul> : null}
                    <Answer question={question} />
                    {question.explanation ? <p className="mt-1 text-ink-muted">{question.explanation}</p> : null}
                    {question.skillTags.length > 0 ? <p className="mt-1 text-sm text-ink-muted">Skill: {question.skillTags.join(", ")}</p> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {test.speaking.length > 0 ? (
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
      ) : null}
    </div>
  );
}
