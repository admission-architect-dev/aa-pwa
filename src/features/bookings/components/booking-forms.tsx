"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { formValues } from "@/features/auth/components/field-errors";

import { WEEKDAY_LABELS } from "../constants/booking.constants";
import {
  addTimeOff,
  bookSession,
  cancelBooking,
  confirmFreeBooking,
  createSessionType,
  markBookingOutcome,
  mentorCancelBooking,
  rateBooking,
  refundMentorCancelled,
  removeTimeOff,
  rescheduleBooking,
  saveBookingNote,
  setMentorListed,
  setSessionTypeActive,
  updateMentorProfile,
} from "../server/actions";

type Result = { ok: true } | { ok: false; error: { message: string; details: { message: string }[] } };

function useRun() {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<Result>, success: string | null, after?: () => void) => {
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      if (success) setMessage({ tone: "success", text: success });
      after?.();
      router.refresh();
    });
  };
  return { message, pending, run, router };
}

const Alert = ({ message }: { message: { tone: "error" | "success"; text: string } | null }) =>
  message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null;

// ─── Students ──────────────────────────────────────────────────────────────

/** Books one slot. With a package credit it confirms at once; otherwise it goes to payment. */
export function BookSlotButton({ mentorId, sessionTypeId, startAt, label, hasCredit }: { mentorId: string; sessionTypeId: string; startAt: string; label: string; hasCredit: boolean }) {
  const router = useRouter();
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await bookSession({ mentorId, sessionTypeId, startAt, idempotencyKey: key, useCredit: hasCredit });
            if (!result.ok) {
              setError(result.error.message);
              router.refresh();
              return;
            }
            router.push(result.data.redirectUrl ?? `/mentorship/${result.data.bookingId}`);
          })
        }
      >
        {label}
      </Button>
      {error ? <span className="mt-1 max-w-48 text-sm text-danger">{error}</span> : null}
    </span>
  );
}

export function CancelBookingButton({ bookingId, warning }: { bookingId: string; warning: string }) {
  const { message, pending, run } = useRun();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Alert message={message} />
      {confirming ? (
        <>
          <p>{warning}</p>
          <div className="flex gap-2">
            <Button disabled={pending} onClick={() => run(() => cancelBooking({ bookingId }), "Cancelled.")}>Yes, cancel</Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>Keep it</Button>
          </div>
        </>
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setConfirming(true)}>Cancel session</Button>
        </div>
      )}
    </div>
  );
}

export function RescheduleForm({ bookingId, options }: { bookingId: string; options: { value: string; label: string }[] }) {
  const { message, pending, run } = useRun();
  const [value, setValue] = useState(options[0]?.value ?? "");
  if (options.length === 0) return <p className="text-ink-muted">No other times are free in the next two weeks.</p>;
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        run(() => rescheduleBooking({ bookingId, startAt: value }), "Moved.");
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <Alert message={message} />
      <label className={LABEL_CLASS}>
        New time
        <select value={value} onChange={(event) => setValue(event.target.value)} className={inputClassName()}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>Move session</Button>
    </form>
  );
}

export function RefundInsteadButton({ bookingId }: { bookingId: string }) {
  const { message, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <Alert message={message} />
      <div>
        <Button variant="secondary" disabled={pending} onClick={() => run(() => refundMentorCancelled({ bookingId }), "Refund issued.")}>
          Get a refund instead of a credit
        </Button>
      </div>
    </div>
  );
}

export function RateForm({ bookingId }: { bookingId: string }) {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const v = formValues(event.currentTarget);
        run(() => rateBooking({ bookingId, rating: v.rating ?? "", comment: v.comment ?? "" }), "Thanks for your rating.");
      }}
      className="flex max-w-md flex-col gap-3"
    >
      <Alert message={message} />
      <fieldset className="flex gap-3">
        <legend className="mb-1 text-sm font-semibold">How was it?</legend>
        {[1, 2, 3, 4, 5].map((stars) => (
          <label key={stars} className="flex items-center gap-1">
            <input type="radio" name="rating" value={stars} required /> {stars}
          </label>
        ))}
      </fieldset>
      <label className={LABEL_CLASS}>Comment (optional)<textarea name="comment" maxLength={1000} rows={3} className={`${inputClassName()} py-2`} /></label>
      <div><Button type="submit" disabled={pending}>Send rating</Button></div>
    </form>
  );
}

// ─── Mentors ───────────────────────────────────────────────────────────────

export function MentorBookingActions({ bookingId, status, isFree, canMarkOutcome }: { bookingId: string; status: string; isFree: boolean; canMarkOutcome: boolean }) {
  const { message, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <Alert message={message} />
      <div className="flex flex-wrap gap-2">
        {status === "pending_approval" && isFree ? <Button disabled={pending} onClick={() => run(() => confirmFreeBooking({ bookingId }), "Confirmed.")}>Confirm</Button> : null}
        {status === "confirmed" && canMarkOutcome ? (
          <>
            <Button disabled={pending} onClick={() => run(() => markBookingOutcome({ bookingId, outcome: "completed" }), "Marked as completed.")}>Mark completed</Button>
            <Button variant="secondary" disabled={pending} onClick={() => run(() => markBookingOutcome({ bookingId, outcome: "no_show" }), "Marked as missed.")}>Student didn&apos;t come</Button>
          </>
        ) : null}
        {["confirmed", "pending_approval"].includes(status) ? (
          <Button variant="ghost" disabled={pending} onClick={() => run(() => mentorCancelBooking({ bookingId }), "Cancelled. The student gets their session back.")}>Cancel session</Button>
        ) : null}
      </div>
    </div>
  );
}

export function NoteForm({ bookingId, initial }: { bookingId: string; initial: { body: string; actionItems: string[]; private: boolean } | null }) {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const actionItems = String(data.get("actionItems") ?? "").split("\n").map((item) => item.trim()).filter(Boolean);
        run(() => saveBookingNote({ bookingId, body: String(data.get("body") ?? ""), actionItems, private: data.get("private") === "on" }), "Notes saved.");
      }}
      className="flex flex-col gap-3"
    >
      <Alert message={message} />
      <label className={LABEL_CLASS}>Notes<textarea name="body" defaultValue={initial?.body ?? ""} required maxLength={10000} rows={6} className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>Action items (one per line)<textarea name="actionItems" defaultValue={initial?.actionItems.join("\n") ?? ""} rows={3} className={`${inputClassName()} py-2`} /></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="private" defaultChecked={initial?.private ?? false} />Private (only you can see these)</label>
      <div><Button type="submit" disabled={pending}>Save notes</Button></div>
    </form>
  );
}

type Rule = { weekday: number; start: string; end: string };

/** Weekly availability in the mentor's own time zone. */
export function MentorProfileForm({ initial, timeZones }: { initial: { headline: string; bio: string; destinations: string[]; timeZone: string; weeklyRules: Rule[] }; timeZones: readonly string[] }) {
  const { message, pending, run } = useRun();
  const [rules, setRules] = useState<Rule[]>(initial.weeklyRules);
  const update = (index: number, change: Partial<Rule>) => setRules((current) => current.map((rule, i) => (i === index ? { ...rule, ...change } : rule)));
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const v = formValues(event.currentTarget);
        run(
          () =>
            updateMentorProfile({
              headline: v.headline ?? "",
              bio: v.bio ?? "",
              destinations: (v.destinations ?? "").split(",").map((item) => item.trim().toUpperCase()).filter(Boolean),
              timeZone: v.timeZone ?? "",
              weeklyRules: rules.map((rule) => ({ weekday: String(rule.weekday), start: rule.start, end: rule.end })),
            }),
          "Saved.",
        );
      }}
      className="flex flex-col gap-4"
    >
      <Alert message={message} />
      <label className={LABEL_CLASS}>Headline<input name="headline" defaultValue={initial.headline} maxLength={120} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>About you<textarea name="bio" defaultValue={initial.bio} maxLength={3000} rows={4} className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>Countries you advise on (2-letter codes, commas)<input name="destinations" defaultValue={initial.destinations.join(", ")} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>
        Your time zone
        <input name="timeZone" list="mentor-zones" defaultValue={initial.timeZone} className={inputClassName()} />
        <datalist id="mentor-zones">{timeZones.map((zone) => <option key={zone} value={zone} />)}</datalist>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Weekly hours (in your time zone, on the quarter hour)</legend>
        {rules.map((rule, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <select aria-label="Day" value={rule.weekday} onChange={(event) => update(index, { weekday: Number(event.target.value) })} className={`${inputClassName()} w-40`}>
              {WEEKDAY_LABELS.map((day, value) => <option key={day} value={value}>{day}</option>)}
            </select>
            <input aria-label="From" type="time" step={900} value={rule.start} onChange={(event) => update(index, { start: event.target.value })} className={`${inputClassName()} w-32`} />
            <span>to</span>
            <input aria-label="To" type="time" step={900} value={rule.end} onChange={(event) => update(index, { end: event.target.value })} className={`${inputClassName()} w-32`} />
            <Button variant="ghost" onClick={() => setRules((current) => current.filter((_, i) => i !== index))}>Remove</Button>
          </div>
        ))}
        <div><Button variant="secondary" onClick={() => setRules((current) => [...current, { weekday: 1, start: "09:00", end: "17:00" }])}>Add hours</Button></div>
      </fieldset>
      <div><Button type="submit" disabled={pending}>Save profile and hours</Button></div>
    </form>
  );
}

export function TimeOffForm() {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const v = formValues(form);
        run(() => addTimeOff({ start: new Date(v.start ?? "").toISOString(), end: new Date(v.end ?? "").toISOString(), note: v.note || null }), "Time off added.", () => form.reset());
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <Alert message={message} />
      <label className={LABEL_CLASS}>From<input name="start" type="datetime-local" required className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>To<input name="end" type="datetime-local" required className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Note<input name="note" maxLength={200} className={inputClassName()} /></label>
      <Button type="submit" variant="secondary" disabled={pending}>Add time off</Button>
    </form>
  );
}

export function RemoveTimeOffButton({ start }: { start: string }) {
  const { pending, run } = useRun();
  return <Button variant="ghost" disabled={pending} onClick={() => run(() => removeTimeOff({ start }), null)}>Remove</Button>;
}

// ─── Admin ─────────────────────────────────────────────────────────────────

export function MentorListedToggle({ mentorId, listed }: { mentorId: string; listed: boolean }) {
  const { pending, run } = useRun();
  return (
    <Button variant="ghost" disabled={pending} onClick={() => run(() => setMentorListed({ mentorId, listed: !listed }), null)}>
      {listed ? "Hide from students" : "Show to students"}
    </Button>
  );
}

export function SessionTypeToggle({ sessionTypeId, active }: { sessionTypeId: string; active: boolean }) {
  const { pending, run } = useRun();
  return (
    <Button variant="ghost" disabled={pending} onClick={() => run(() => setSessionTypeActive({ sessionTypeId, active: !active }), null)}>
      {active ? "Turn off" : "Turn on"}
    </Button>
  );
}

export function SessionTypeForm({ products }: { products: { id: string; name: string }[] }) {
  const { message, pending, run } = useRun();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const v = formValues(form);
        run(
          () =>
            createSessionType({
              name: v.name ?? "",
              description: v.description ?? "",
              durationMinutes: v.durationMinutes ?? "",
              bufferBeforeMinutes: v.bufferBeforeMinutes ?? "0",
              bufferAfterMinutes: v.bufferAfterMinutes ?? "0",
              minNoticeHours: v.minNoticeHours ?? "12",
              maxAdvanceDays: v.maxAdvanceDays ?? "60",
              productId: v.productId || null,
            }),
          "Session type created.",
          () => form.reset(),
        );
      }}
      className="grid gap-3 sm:grid-cols-3"
    >
      <div className="sm:col-span-3"><Alert message={message} /></div>
      <label className={LABEL_CLASS}>Name<input name="name" required maxLength={80} className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Description<input name="description" maxLength={500} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Length (minutes)<input name="durationMinutes" inputMode="numeric" defaultValue="60" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Gap before (minutes)<input name="bufferBeforeMinutes" inputMode="numeric" defaultValue="0" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Gap after (minutes)<input name="bufferAfterMinutes" inputMode="numeric" defaultValue="15" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Minimum notice (hours)<input name="minNoticeHours" inputMode="numeric" defaultValue="12" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Bookable up to (days ahead)<input name="maxAdvanceDays" inputMode="numeric" defaultValue="60" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>
        Paid with
        <select name="productId" className={inputClassName()}>
          <option value="">Free (mentor confirms)</option>
          {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
        </select>
      </label>
      <div className="sm:col-span-3"><Button type="submit" disabled={pending}>Create session type</Button></div>
    </form>
  );
}
