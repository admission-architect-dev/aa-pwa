import { VISA_DISCLAIMER } from "../service-types";
import type { RequestView } from "../server/services";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: DISPLAY_TIME_ZONE });

export const STATUS_LABEL: Record<string, string> = {
  submitted: "Received",
  quoted: "Quote ready",
  accepted: "Waiting for payment",
  paid: "Paid",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** The shared read-only part of a request: details, quote and messages. */
export function RequestDetail({ request }: { request: RequestView }) {
  return (
    <div className="flex flex-col gap-6">
      {request.visa ? <p className="rounded-lg bg-canvas px-4 py-3 text-sm">{VISA_DISCLAIMER}</p> : null}
      <dl className="grid max-w-2xl gap-x-6 gap-y-1 sm:grid-cols-[12rem_1fr]">
        {Object.entries(request.data).filter(([, value]) => value !== null && value !== "").map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="text-ink-muted capitalize">{key.replace(/([A-Z])/g, " $1").toLowerCase()}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {request.quote ? (
        <p className="font-semibold">
          Quote: {request.quote.amount}
          <span className="font-normal text-ink-muted"> · {request.quote.expired && request.status === "quoted" ? "expired" : `valid until ${dateFormat.format(new Date(request.quote.validUntil))}`}{request.quote.note ? ` · ${request.quote.note}` : ""}</span>
        </p>
      ) : null}
      <section aria-labelledby="messages">
        <h2 id="messages" className="text-lg font-semibold">Messages</h2>
        {request.messages.length === 0 ? <p className="text-ink-muted">No messages yet.</p> : null}
        <ul className="mt-2 flex flex-col gap-2">
          {request.messages.map((message, index) => (
            <li key={index} className={`rounded-lg px-4 py-2 ${message.staff ? "bg-brand-soft" : "bg-canvas"}`}>
              <p className="text-sm text-ink-muted">{message.staff ? "Admission Architect" : "Student"} · {dateFormat.format(new Date(message.at))}</p>
              <p className="whitespace-pre-line">{message.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
