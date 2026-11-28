"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { draftableSections, ESSAY_RUBRICS, MAX_DRAFTS } from "../constants/ai-draft.constants";
import { EXAM_LIST, EXAMS, type ExamKey, sectionLabel } from "../constants/engine.constants";
import { RUBRICS } from "../rubrics";
import { draftQuestionsWithAi } from "../server/actions";

/** Studio: ask the AI for draft questions. They arrive as drafts for an author to check. */
export function AiDraftForm() {
  const router = useRouter();
  const [exam, setExam] = useState<ExamKey>("IELTS");
  const [section, setSection] = useState(draftableSections("IELTS")[0]!);
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState(3);
  const [topic, setTopic] = useState("");
  const [rubric, setRubric] = useState("");
  const [result, setResult] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const rubrics = ESSAY_RUBRICS[`${exam}:${section}`] ?? null;

  function changeSection(next: string, forExam = exam) {
    setSection(next);
    setRubric(ESSAY_RUBRICS[`${forExam}:${next}`]?.[0] ?? "");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setResult(null);
    startTransition(async () => {
      const outcome = await draftQuestionsWithAi({ exam, section, count: rubrics ? Math.min(count, 3) : count, difficulty, topic, rubric });
      if (!outcome.ok) return setResult({ tone: "error", text: outcome.error.message });
      const { created, rejected, passageId } = outcome.data;
      setResult({
        tone: created > 0 ? "success" : "error",
        text:
          created > 0
            ? `Added ${created} draft question${created === 1 ? "" : "s"}${passageId ? " with a new passage" : ""}${rejected ? ` (${rejected} failed the checks and were left out)` : ""}. Open each one, check the facts and the answer key, then send it for review.`
            : "None of the AI's questions passed the checks. Please try again.",
      });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
      <label className={LABEL_CLASS}>
        Exam
        <select
          value={exam}
          onChange={(event) => {
            const next = event.target.value as ExamKey;
            setExam(next);
            changeSection(draftableSections(next)[0]!, next);
          }}
          className={inputClassName()}
        >
          {EXAM_LIST.map((key) => <option key={key} value={key}>{EXAMS[key].label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Section
        <select value={section} onChange={(event) => changeSection(event.target.value)} className={inputClassName()}>
          {draftableSections(exam).map((key) => <option key={key} value={key}>{sectionLabel(exam, key)}</option>)}
        </select>
      </label>
      {rubrics ? (
        <label className={LABEL_CLASS}>
          Essay type
          <select value={rubric} onChange={(event) => setRubric(event.target.value)} className={inputClassName()}>
            {rubrics.map((key) => <option key={key} value={key}>{RUBRICS[key]?.label ?? key}</option>)}
          </select>
        </label>
      ) : null}
      <label className={LABEL_CLASS}>
        How many
        <select value={count} onChange={(event) => setCount(Number(event.target.value))} className={inputClassName()}>
          {Array.from({ length: rubrics ? 3 : MAX_DRAFTS }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Difficulty (1 easiest, 5 hardest)
        <select value={difficulty} onChange={(event) => setDifficulty(Number(event.target.value))} className={inputClassName()}>
          {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className={`${LABEL_CLASS} sm:col-span-3`}>
        Topic (optional)
        <input value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={150} placeholder="For example: renewable energy, probability, contract law" className={inputClassName()} />
      </label>
      <div className="sm:col-span-3 flex flex-col gap-3">
        <p className="text-sm text-ink-muted">
          The AI writes original questions with answers and explanations. They&apos;re saved as drafts marked &ldquo;AI-generated&rdquo;: check each one before sending it for review. Listening can&apos;t be drafted (it needs audio).
        </p>
        <div>
          <Button type="submit" disabled={pending}>{pending ? "Drafting… (up to a minute)" : "Draft with AI"}</Button>
        </div>
        {result ? <FormAlert tone={result.tone}>{result.text}</FormAlert> : null}
      </div>
    </form>
  );
}
