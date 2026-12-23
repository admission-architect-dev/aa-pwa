"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { EXAMS, type ExamKey, ORIGINS, QUESTION_TYPES, type QuestionType } from "../constants/engine.constants";
import { createStimulus, createTestForm, reviewEssay, saveQuestion, setScoreScale, setTestFormStatus, transitionQuestion } from "../server/actions";

type Message = { tone: "error" | "success"; text: string } | null;
type Result = { ok: true } | { ok: false; error: { message: string; details: { field?: string; message: string }[] } };

function useRun() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<Result>, success: string, after?: () => void) => {
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        const detail = result.error.details[0];
        setMessage({ tone: "error", text: detail ? `${detail.field ? `${detail.field}: ` : ""}${detail.message}` : result.error.message });
        return;
      }
      setMessage({ tone: "success", text: success });
      after?.();
      router.refresh();
    });
  };
  return { message, pending, run, router };
}

const lines = (value: string | null) => (value ?? "").split("\n").map((line) => line.trim()).filter(Boolean);

export type EditableQuestion = {
  questionKey?: string;
  exam: ExamKey;
  section: string;
  type: QuestionType;
  stem: string;
  options: string[];
  prompts: string[];
  answer: string[];
  tolerance: number;
  marks: number;
  partialCredit: boolean;
  explanation: string;
  skillTags: string[];
  difficulty: number;
  stimulusId: string | null;
  minWords: number | null;
  rubric: string | null;
  origin: keyof typeof ORIGINS;
  originNote: string;
};

/** MOCK-01: write or edit a question. Saving a live question creates the next version as a draft. */
export function QuestionForm({ initial, stimuli, rubrics }: { initial: EditableQuestion | null; stimuli: { id: string; title: string; exam: ExamKey }[]; rubrics: { key: string; label: string }[] }) {
  const { message, pending, run, router } = useRun();
  const [exam, setExam] = useState<ExamKey>(initial?.exam ?? "IELTS");
  const [type, setType] = useState<QuestionType>(initial?.type ?? "single_choice");
  const sections = Object.entries(EXAMS[exam].sections);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "");
    run(
      async () => {
        const result = await saveQuestion({
          ...(initial?.questionKey ? { questionKey: initial.questionKey } : {}),
          exam,
          section: get("section"),
          type,
          stem: get("stem"),
          options: lines(get("options")),
          prompts: lines(get("prompts")),
          answer: lines(get("answer")),
          tolerance: get("tolerance") || "0",
          marks: get("marks") || "1",
          partialCredit: data.get("partialCredit") === "on",
          explanation: get("explanation"),
          skillTags: get("skillTags").split(",").map((tag) => tag.trim()).filter(Boolean),
          difficulty: get("difficulty") || "3",
          stimulusId: get("stimulusId") || null,
          minWords: get("minWords") || null,
          rubric: get("rubric") || null,
          origin: get("origin"),
          originNote: get("originNote"),
        });
        if (result.ok && !initial) router.push(`/studio/questions/${result.data.id}`);
        return result;
      },
      "Saved as a draft.",
    );
  }

  const choice = type === "single_choice" || type === "multiple_choice" || type === "matching";
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>
        Exam
        <select value={exam} onChange={(event) => setExam(event.target.value as ExamKey)} className={inputClassName()}>
          {Object.entries(EXAMS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Section
        <select name="section" defaultValue={initial?.section} key={exam} className={inputClassName()}>
          {sections.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Type
        <select value={type} onChange={(event) => setType(event.target.value as QuestionType)} className={inputClassName()}>
          {Object.entries(QUESTION_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Passage or audio (optional)
        <select name="stimulusId" defaultValue={initial?.stimulusId ?? ""} className={inputClassName()}>
          <option value="">None</option>
          {stimuli.filter((stimulus) => stimulus.exam === exam).map((stimulus) => <option key={stimulus.id} value={stimulus.id}>{stimulus.title}</option>)}
        </select>
      </label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Question<textarea name="stem" defaultValue={initial?.stem} rows={4} required className={`${inputClassName()} py-2`} /></label>
      {choice ? <label className={LABEL_CLASS}>Options (one per line)<textarea name="options" defaultValue={initial?.options.join("\n")} rows={5} className={`${inputClassName()} py-2`} /></label> : null}
      {type === "matching" ? <label className={LABEL_CLASS}>Prompts to match (one per line)<textarea name="prompts" defaultValue={initial?.prompts.join("\n")} rows={5} className={`${inputClassName()} py-2`} /></label> : null}
      {type !== "essay" ? (
        <label className={LABEL_CLASS}>
          Correct answer(s), one per line
          <textarea name="answer" defaultValue={initial?.answer.join("\n")} rows={4} className={`${inputClassName()} py-2`} />
          <span className="font-normal text-ink-muted">
            {type === "gap_fill" || type === "short_answer" ? "Every accepted spelling on its own line (e.g. colour, color)." : type === "matching" ? "One answer per prompt, in the same order." : type === "true_false_not_given" ? "TRUE, FALSE or NOT GIVEN." : type === "numeric" ? "One number." : "Copy the option text exactly."}
          </span>
        </label>
      ) : (
        <>
          <label className={LABEL_CLASS}>
            Marking rubric
            <select name="rubric" defaultValue={initial?.rubric ?? ""} className={inputClassName()}>
              <option value="">Choose…</option>
              {rubrics.map((rubric) => <option key={rubric.key} value={rubric.key}>{rubric.label}</option>)}
            </select>
          </label>
          <label className={LABEL_CLASS}>Minimum words<input name="minWords" inputMode="numeric" defaultValue={initial?.minWords ?? ""} className={inputClassName()} /></label>
        </>
      )}
      {type === "numeric" ? <label className={LABEL_CLASS}>Allowed difference<input name="tolerance" inputMode="decimal" defaultValue={initial?.tolerance ?? 0} className={inputClassName()} /></label> : null}
      <label className={LABEL_CLASS}>Marks<input name="marks" inputMode="decimal" defaultValue={initial?.marks ?? 1} className={inputClassName()} /></label>
      {type === "multiple_choice" ? <label className="flex items-center gap-2 self-end pb-3"><input type="checkbox" name="partialCredit" defaultChecked={initial?.partialCredit} />Part marks for each right option</label> : null}
      <label className={LABEL_CLASS}>Difficulty (1–5)<input name="difficulty" inputMode="numeric" defaultValue={initial?.difficulty ?? 3} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Skill tags (comma separated)<input name="skillTags" defaultValue={initial?.skillTags.join(", ")} placeholder="inference, detail" className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Explanation (shown after submission)<textarea name="explanation" defaultValue={initial?.explanation} rows={3} className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>
        Where it came from (MOCK-14)
        <select name="origin" defaultValue={initial?.origin ?? "in_house"} className={inputClassName()}>
          {Object.entries(ORIGINS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>Source note (licence, reviewer)<input name="originNote" defaultValue={initial?.originNote} maxLength={500} className={inputClassName()} /></label>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Save draft</Button></div>
    </form>
  );
}

export function QuestionWorkflow({ questionId, status, canPublish }: { questionId: string; status: string; canPublish: boolean }) {
  const { message, pending, run } = useRun();
  const move = (to: "in_review" | "live" | "retired" | "draft", label: string) => run(() => transitionQuestion({ questionId, to }), label);
  return (
    <div className="flex flex-col gap-2">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <div className="flex flex-wrap gap-2">
        {status === "draft" ? <Button disabled={pending} onClick={() => move("in_review", "Sent for review.")}>Send for review</Button> : null}
        {status === "in_review" ? <Button variant="secondary" disabled={pending} onClick={() => move("draft", "Back to draft.")}>Back to draft</Button> : null}
        {status === "in_review" && canPublish ? <Button disabled={pending} onClick={() => move("live", "Published.")}>Publish</Button> : null}
        {status === "live" && canPublish ? <Button variant="secondary" disabled={pending} onClick={() => move("retired", "Retired.")}>Retire</Button> : null}
      </div>
    </div>
  );
}

export function PassageForm() {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        run(() => createStimulus({ exam: String(data.get("exam")), title: String(data.get("title")), kind: String(data.get("kind")), text: String(data.get("text")), origin: String(data.get("origin")) }), "Saved.", () => form.reset());
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Exam<select name="exam" className={inputClassName()}>{Object.entries(EXAMS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Kind<select name="kind" className={inputClassName()}><option value="passage">Reading passage</option><option value="data">Data set</option></select></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Title<input name="title" required maxLength={200} className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Text (blank line between paragraphs)<textarea name="text" required rows={10} className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>Where it came from<select name="origin" className={inputClassName()}>{Object.entries(ORIGINS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <div className="self-end"><Button type="submit" disabled={pending}>Save passage</Button></div>
    </form>
  );
}

/** Listening tracks are uploaded as raw bytes; the server checks the real file type. */
export function AudioUploadForm() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const file = data.get("file");
        if (!(file instanceof File) || file.size === 0) return setMessage({ tone: "error", text: "Choose an audio file." });
        const query = new URLSearchParams({ exam: String(data.get("exam")), title: String(data.get("title")), origin: String(data.get("origin")) });
        startTransition(async () => {
          const response = await fetch(`/api/v1/mock/audio?${query.toString()}`, { method: "POST", body: file });
          setMessage(response.ok ? { tone: "success", text: "Uploaded." } : { tone: "error", text: "Upload failed. Use MP3, M4A, OGG or WAV up to 30 MB." });
          if (response.ok) {
            form.reset();
            router.refresh();
          }
        });
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Exam<select name="exam" className={inputClassName()}>{Object.entries(EXAMS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Title<input name="title" required maxLength={200} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Where it came from<select name="origin" className={inputClassName()}>{Object.entries(ORIGINS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Audio file<input name="file" type="file" accept="audio/*" required className="text-sm" /></label>
      <div><Button type="submit" disabled={pending}>Upload recording</Button></div>
    </form>
  );
}

/** A test form: one section per line as "section key | title | minutes | question keys (comma)". */
export function TestFormBuilder() {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const mode = String(data.get("mode"));
        const sections = lines(String(data.get("sections"))).map((line) => {
          const [key = "", title = "", minutes = "", keys = "", hard = "", routeFrom = "", threshold = "60"] = line.split("|").map((part) => part.trim());
          const list = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
          return {
            key,
            title,
            minutes,
            questionKeys: mode === "practice" ? [] : list(keys),
            hardQuestionKeys: list(hard),
            routeFrom: routeFrom || null,
            thresholdPercent: threshold,
            poolCount: mode === "practice" ? keys || "0" : "0",
          };
        });
        run(
          () => createTestForm({ formKey: String(data.get("formKey")), exam: String(data.get("exam")), title: String(data.get("title")), description: String(data.get("description")), mode, free: data.get("free") === "on", sections }),
          "Form created as a draft. Publish it when ready.",
          () => form.reset(),
        );
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Form key<input name="formKey" required placeholder="ielts-academic-mock-1" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Exam<select name="exam" className={inputClassName()}>{Object.entries(EXAMS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Title<input name="title" required className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Mode<select name="mode" className={inputClassName()}><option value="full">Full mock</option><option value="practice">Practice set</option></select></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Description<input name="description" className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>
        Sections, one per line
        <textarea name="sections" rows={5} required className={`${inputClassName()} py-2 font-mono text-sm`} placeholder={"reading | Reading | 60 | ielts-reading-ab12cd34, ielts-reading-ef56gh78\nquantitative | Quant | 35 | easy-keys | hard-keys | verbal | 60"} />
        <span className="font-normal text-ink-muted">section key | title | minutes | question keys (practice: how many to draw) | harder keys | route from section | % needed</span>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" name="free" />Free (one attempt per person)</label>
      <div><Button type="submit" disabled={pending}>Create form</Button></div>
    </form>
  );
}

export function FormStatusButton({ formId, status }: { formId: string; status: string }) {
  const { pending, run } = useRun();
  if (status === "retired") return null;
  return (
    <Button variant="ghost" disabled={pending} onClick={() => run(() => setTestFormStatus({ formId, status: status === "live" ? "retired" : "live" }), "Done.")}>
      {status === "live" ? "Retire" : "Publish"}
    </Button>
  );
}

/** MOCK-06: one row per line, "minimum raw, score". */
export function ScaleForm() {
  const { message, pending, run } = useRun();
  const [exam, setExam] = useState<ExamKey>("IELTS");
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const rows = lines(String(data.get("rows"))).map((line) => {
          const [minRaw = "", score = ""] = line.split(",").map((part) => part.trim());
          return { minRaw, score };
        });
        run(() => setScoreScale({ exam, section: String(data.get("section")), rows, sourceNote: String(data.get("sourceNote")) }), "New table version is now active.");
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Exam<select value={exam} onChange={(event) => setExam(event.target.value as ExamKey)} className={inputClassName()}>{Object.entries(EXAMS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Section<select name="section" key={exam} className={inputClassName()}>{Object.entries(EXAMS[exam].sections).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className={LABEL_CLASS}>Rows: minimum raw, score<textarea name="rows" rows={8} required placeholder={"39, 9\n37, 8.5\n35, 8"} className={`${inputClassName()} py-2 font-mono text-sm`} /></label>
      <label className={LABEL_CLASS}>Where the table comes from<textarea name="sourceNote" rows={3} required className={`${inputClassName()} py-2`} /></label>
      <div><Button type="submit" disabled={pending}>Save table</Button></div>
    </form>
  );
}

export function EssayReviewForm({ gradeId, criteria }: { gradeId: string; criteria: { name: string; min: number; max: number }[] }) {
  const { message, pending, run } = useRun();
  return (
    <form
      method="post"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        run(() => reviewEssay({ gradeId, criteria: criteria.map((criterion) => ({ name: criterion.name, score: String(data.get(`score-${criterion.name}`) ?? ""), feedback: String(data.get(`feedback-${criterion.name}`) ?? "") })) }), "Graded.");
      }}
      className="flex flex-col gap-3"
    >
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      {criteria.map((criterion) => (
        <div key={criterion.name} className="grid gap-2 sm:grid-cols-[12rem_1fr]">
          <label className={LABEL_CLASS}>{criterion.name} ({criterion.min}–{criterion.max})<input name={`score-${criterion.name}`} inputMode="decimal" required className={inputClassName()} /></label>
          <label className={LABEL_CLASS}>Feedback<input name={`feedback-${criterion.name}`} required maxLength={1500} className={inputClassName()} /></label>
        </div>
      ))}
      <div><Button type="submit" disabled={pending}>Save grade</Button></div>
    </form>
  );
}
