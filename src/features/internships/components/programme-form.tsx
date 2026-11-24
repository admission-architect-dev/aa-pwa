"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";
import { toMinor } from "@/features/payments/money";

import { DELIVERABLES, type Deliverable, FIELD_KEYS, FIELDS, type InternshipField } from "../constants";
import { saveProgramme } from "../server/actions";

type Task = { key: string; title: string; description: string; dueDate: string; deliverable: Deliverable; rubric: string; required: boolean };
type Milestone = { key: string; title: string; week: number; tasks: Task[] };

export type ProgrammeFormValues = {
  programmeId?: string;
  title: string;
  field: InternshipField;
  description: string;
  outcomes: string[];
  eligibility: { minAge: number | null; levels: string[]; skills: string[] };
  weeklyHours: number;
  durationWeeks: number;
  seats: number;
  startDate: string;
  deadline: string;
  fee: { amountMinor: number; currency: "PKR" | "USD" | "GBP" } | null;
  attendancePercent: number;
  milestones: Milestone[];
  screeningQuestions: string[];
};

const lines = (value: string) => value.split("\n").map((line) => line.trim()).filter(Boolean);
/** A key no other task or milestone has (only called from click handlers). */
const freshKey = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const emptyTask = (key: string): Task => ({ key, title: "", description: "", dueDate: "", deliverable: "file", rubric: "", required: true });

/** SRD 4.11 step 2: a programme with weekly milestones and tasks (VINT-02 is checked on the server). */
export function ProgrammeForm({ initial, orgId, detailBasePath }: { initial?: ProgrammeFormValues; orgId?: string; detailBasePath: string }) {
  const router = useRouter();
  const [milestones, setMilestones] = useState<Milestone[]>(initial?.milestones ?? [{ key: "m1", title: "Week 1", week: 1, tasks: [emptyTask("t1")] }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const updateMilestone = (index: number, change: Partial<Milestone>) => setMilestones((current) => current.map((milestone, position) => (position === index ? { ...milestone, ...change } : milestone)));
  const updateTask = (milestoneIndex: number, taskIndex: number, change: Partial<Task>) =>
    setMilestones((current) => current.map((milestone, position) => (position === milestoneIndex ? { ...milestone, tasks: milestone.tasks.map((task, index) => (index === taskIndex ? { ...task, ...change } : task)) } : milestone)));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const feeText = text("fee");
    const fee = feeText ? toMinor(feeText) : null;
    if (feeText && fee === null) {
      setErrors({ fee: "Enter an amount, or leave empty for a free programme" });
      return;
    }
    const minAge = text("minAge");
    startTransition(async () => {
      const result = await saveProgramme({
        ...(initial?.programmeId ? { programmeId: initial.programmeId } : {}),
        ...(orgId ? { orgId } : {}),
        title: text("title"),
        field: text("field") as InternshipField,
        description: text("description"),
        outcomes: lines(text("outcomes")),
        eligibility: { minAge: minAge ? Number(minAge) : null, levels: lines(text("levels")), skills: lines(text("skills")) },
        weeklyHours: Number(text("weeklyHours")),
        durationWeeks: Number(text("durationWeeks")),
        seats: Number(text("seats")),
        startDate: text("startDate"),
        deadline: text("deadline"),
        fee: fee !== null && fee > 0 ? { amountMinor: fee, currency: text("currency") as "PKR" } : null,
        attendancePercent: Number(text("attendancePercent")),
        milestones: milestones.map((milestone) => ({ ...milestone, tasks: milestone.tasks.map((task) => ({ ...task })) })),
        screeningQuestions: lines(text("questions")),
      });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setErrors({});
      if (!initial?.programmeId) {
        router.push(`${detailBasePath}/${result.data.programmeId}`);
        return;
      }
      setAlert({ tone: "success", text: "Saved." });
      router.refresh();
    });
  }

  const error = (name: string) => (errors[name] ? <span className={ERROR_CLASS}>{errors[name]}</span> : null);

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? (
        <div className="sm:col-span-2">
          <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
        </div>
      ) : null}
      <label className={`${LABEL_CLASS} sm:col-span-2`}>
        Title
        <input name="title" defaultValue={initial?.title} maxLength={200} className={inputClassName(Boolean(errors.title))} />
        {error("title")}
      </label>
      <label className={LABEL_CLASS}>
        Field
        <select name="field" defaultValue={initial?.field ?? "marketing"} className={inputClassName()}>
          {FIELD_KEYS.map((key) => (
            <option key={key} value={key}>
              {FIELDS[key]}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Minimum age <span className="font-normal text-ink-muted">(optional)</span>
        <input name="minAge" inputMode="numeric" defaultValue={initial?.eligibility.minAge ?? ""} className={inputClassName(Boolean(errors["eligibility.minAge"]))} />
      </label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>
        Description
        <textarea name="description" rows={4} maxLength={10_000} defaultValue={initial?.description} className={`${inputClassName(Boolean(errors.description))} py-2`} />
        {error("description")}
      </label>
      <label className={LABEL_CLASS}>
        Learning outcomes <span className="font-normal text-ink-muted">(one per line)</span>
        <textarea name="outcomes" rows={3} defaultValue={initial?.outcomes.join("\n")} className={`${inputClassName(Boolean(errors.outcomes))} py-2`} />
        {error("outcomes")}
      </label>
      <label className={LABEL_CLASS}>
        Screening questions <span className="font-normal text-ink-muted">(one per line, up to 5)</span>
        <textarea name="questions" rows={3} defaultValue={initial?.screeningQuestions.join("\n")} className={`${inputClassName()} py-2`} />
      </label>
      <label className={LABEL_CLASS}>
        Levels <span className="font-normal text-ink-muted">(optional, one per line)</span>
        <textarea name="levels" rows={2} defaultValue={initial?.eligibility.levels.join("\n")} className={`${inputClassName()} py-2`} />
      </label>
      <label className={LABEL_CLASS}>
        Skills wanted <span className="font-normal text-ink-muted">(optional, one per line)</span>
        <textarea name="skills" rows={2} defaultValue={initial?.eligibility.skills.join("\n")} className={`${inputClassName()} py-2`} />
      </label>
      <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
        <label className={LABEL_CLASS}>
          Weeks
          <input name="durationWeeks" inputMode="numeric" defaultValue={initial?.durationWeeks ?? 6} className={inputClassName(Boolean(errors.durationWeeks))} />
          {error("durationWeeks")}
        </label>
        <label className={LABEL_CLASS}>
          Hours a week
          <input name="weeklyHours" inputMode="numeric" defaultValue={initial?.weeklyHours ?? 8} className={inputClassName(Boolean(errors.weeklyHours))} />
          {error("weeklyHours")}
        </label>
        <label className={LABEL_CLASS}>
          Seats
          <input name="seats" inputMode="numeric" defaultValue={initial?.seats ?? 20} className={inputClassName(Boolean(errors.seats))} />
          {error("seats")}
        </label>
        <label className={LABEL_CLASS}>
          Attendance needed %
          <input name="attendancePercent" inputMode="numeric" defaultValue={initial?.attendancePercent ?? 80} className={inputClassName(Boolean(errors.attendancePercent))} />
        </label>
      </div>
      <label className={LABEL_CLASS}>
        Applications close
        <input name="deadline" type="date" defaultValue={initial?.deadline} className={inputClassName(Boolean(errors.deadline))} />
        {error("deadline")}
      </label>
      <label className={LABEL_CLASS}>
        Starts
        <input name="startDate" type="date" defaultValue={initial?.startDate} className={inputClassName(Boolean(errors.startDate))} />
        {error("startDate")}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL_CLASS}>
          Fee <span className="font-normal text-ink-muted">(empty = free)</span>
          <input name="fee" inputMode="decimal" defaultValue={initial?.fee ? String(initial.fee.amountMinor / 100) : ""} className={inputClassName(Boolean(errors.fee))} />
          {error("fee")}
        </label>
        <label className={LABEL_CLASS}>
          Currency
          <select name="currency" defaultValue={initial?.fee?.currency ?? "PKR"} className={inputClassName()}>
            <option>PKR</option>
            <option>USD</option>
            <option>GBP</option>
          </select>
        </label>
      </div>

      <fieldset className="flex flex-col gap-4 sm:col-span-2">
        <legend className="mb-1 text-lg font-semibold">Milestones and tasks</legend>
        {error("milestones")}
        {milestones.map((milestone, milestoneIndex) => (
          <div key={milestone.key} className="flex flex-col gap-3 rounded-lg border border-line p-3">
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <label className={LABEL_CLASS}>
                Milestone
                <input value={milestone.title} onChange={(event) => updateMilestone(milestoneIndex, { title: event.target.value })} className={inputClassName()} />
              </label>
              <label className={LABEL_CLASS}>
                Week
                <input value={milestone.week} inputMode="numeric" onChange={(event) => updateMilestone(milestoneIndex, { week: Number(event.target.value) || 1 })} className={inputClassName()} />
              </label>
            </div>
            {milestone.tasks.map((task, taskIndex) => (
              <div key={task.key} className="grid gap-2 rounded-lg bg-canvas p-3 sm:grid-cols-3">
                <label className={`${LABEL_CLASS} sm:col-span-2`}>
                  Task
                  <input value={task.title} onChange={(event) => updateTask(milestoneIndex, taskIndex, { title: event.target.value })} className={inputClassName()} />
                </label>
                <label className={LABEL_CLASS}>
                  Due
                  <input type="date" value={task.dueDate} onChange={(event) => updateTask(milestoneIndex, taskIndex, { dueDate: event.target.value })} className={inputClassName()} />
                </label>
                <label className={LABEL_CLASS}>
                  Hand in as
                  <select value={task.deliverable} onChange={(event) => updateTask(milestoneIndex, taskIndex, { deliverable: event.target.value as Deliverable })} className={inputClassName()}>
                    {DELIVERABLES.map((deliverable) => (
                      <option key={deliverable} value={deliverable}>
                        {deliverable === "file" ? "A file" : deliverable === "link" ? "A link" : "Written answer"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={`${LABEL_CLASS} sm:col-span-2`}>
                  How it&apos;s marked
                  <input value={task.rubric} onChange={(event) => updateTask(milestoneIndex, taskIndex, { rubric: event.target.value })} className={inputClassName()} />
                </label>
                <label className={`${LABEL_CLASS} sm:col-span-3`}>
                  Instructions
                  <textarea rows={2} value={task.description} onChange={(event) => updateTask(milestoneIndex, taskIndex, { description: event.target.value })} className={`${inputClassName()} py-2`} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={task.required} onChange={(event) => updateTask(milestoneIndex, taskIndex, { required: event.target.checked })} />
                  Required to complete
                </label>
                <div className="sm:col-span-2 sm:text-right">
                  <Button type="button" variant="ghost" onClick={() => updateMilestone(milestoneIndex, { tasks: milestone.tasks.filter((_, index) => index !== taskIndex) })}>
                    Remove task
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => updateMilestone(milestoneIndex, { tasks: [...milestone.tasks, emptyTask(freshKey("t"))] })}>
                Add a task
              </Button>
              {milestones.length > 1 ? (
                <Button type="button" variant="ghost" onClick={() => setMilestones((current) => current.filter((_, index) => index !== milestoneIndex))}>
                  Remove milestone
                </Button>
              ) : null}
            </div>
          </div>
        ))}
        <div>
          <Button type="button" variant="secondary" onClick={() => setMilestones((current) => [...current, { key: freshKey("m"), title: `Week ${current.length + 1}`, week: current.length + 1, tasks: [emptyTask(freshKey("t"))] }])}>
            Add a milestone
          </Button>
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : initial?.programmeId ? "Save programme" : "Create draft"}
        </Button>
      </div>
    </form>
  );
}
