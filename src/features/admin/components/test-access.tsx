"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { EXAM_LIST, EXAMS, type ExamKey } from "@/features/mock-engine/constants/engine.constants";
import type { AdminTestAccess } from "@/features/mock-engine/server/practice-access";
import { formatDate } from "@/lib/time/format-date";

import { allowExtraAttempt, giveTestAccess, removeTestAccess } from "../server/actions";

type Result = { ok: true } | { ok: false; error: { message: string; details: { message: string }[] } };

const STATES = { in_progress: "Taking it now", finished: "Finished", can_start: "Can start again" } as const;

/** A button that asks before it acts. */
function ConfirmButton({ label, question, yes, pending, onYes }: { label: string; question: string; yes: string; pending: boolean; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant="secondary" disabled={pending} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <div role="alertdialog" aria-label={question} className="flex flex-col gap-3 rounded-card border border-danger/40 bg-danger-soft p-4">
      <p className="font-semibold text-ink">{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button autoFocus disabled={pending} onClick={() => { setAsking(false); onYes(); }}>{yes}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </div>
  );
}

/** Admin > Users > a student: open one exam's later practice tests, and allow one more attempt. */
export function TestAccess({ userId, name, data }: { userId: string; name: string; data: AdminTestAccess }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [exam, setExam] = useState<ExamKey>("IELTS");
  const run = (work: () => Promise<Result>) =>
    startTransition(async () => {
      const result = await work();
      setProblem(result.ok ? null : (result.error.details[0]?.message ?? result.error.message));
      if (result.ok) router.refresh();
    });
  const give = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const lastDay = String(new FormData(event.currentTarget).get("lastDay") ?? "");
    if (!lastDay) return setProblem("Choose an end date.");
    run(() => giveTestAccess({ userId, exam, lastDay }));
  };
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {problem ? <FormAlert tone="error">{problem}</FormAlert> : null}
      <div>
        <p className="text-ink-muted">Practice test 1 is free for everyone. Access opens the later tests for one exam, until the end of the last day (Pakistan time).</p>
        {data.access.length === 0 ? <p className="mt-3 font-semibold">No access now.</p> : (
          <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface">
            {data.access.map((item, index) => (
              <li key={index} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span><strong>{item.exam ? EXAMS[item.exam].label : "All exams (older premium)"}</strong>{item.lastDay ? `, until ${formatDate(item.lastDay)}` : ", no end date"}</span>
                {item.removable && item.exam ? <ConfirmButton label="Remove" question={`Remove ${name}'s ${EXAMS[item.exam].label} access? They can finish a test they've started.`} yes="Yes, remove" pending={pending} onYes={() => item.exam && run(() => removeTestAccess({ userId, exam: item.exam as ExamKey }))} /> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <form noValidate onSubmit={give} className="flex flex-wrap items-end gap-3">
        <label className={LABEL_CLASS}>
          Exam
          <select value={exam} onChange={(event) => setExam(event.target.value as ExamKey)} className={inputClassName()}>
            {EXAM_LIST.map((key) => <option key={key} value={key}>{EXAMS[key].label}</option>)}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Last day
          <input type="date" name="lastDay" min={data.today} required className={inputClassName()} />
        </label>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Give"}</Button>
      </form>
      <div>
        <h3 className="font-semibold">Practice tests started</h3>
        {data.tests.length === 0 ? <p className="mt-2 text-ink-muted">None yet.</p> : (
          <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
            {data.tests.map((test) => (
              <li key={test.formKey} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span><strong className="block">{test.title}</strong><span className="text-sm text-ink-muted">{STATES[test.state]} · {test.attempts} {test.attempts === 1 ? "attempt" : "attempts"}</span></span>
                {test.state === "finished" ? <ConfirmButton label="Allow one more attempt" question={`Let ${name} take ${test.title} once more? The old attempt and its results are kept.`} yes="Yes, allow it" pending={pending} onYes={() => run(() => allowExtraAttempt({ userId, formKey: test.formKey }))} /> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
