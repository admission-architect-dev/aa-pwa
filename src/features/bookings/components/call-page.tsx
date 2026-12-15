import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonClassName } from "@/components/ui/button";
import { CONTACT } from "@/config/contact";

import type { CallView } from "../server/booking-video";
import { formatCallDay, formatCallTime } from "./booking-labels";
import { RefreshAt } from "./refresh-at";
import { VideoCall } from "./video-call";

function Message({ title, children, backHref }: { title: string; children: ReactNode; backHref: string }) {
  return (
    <section aria-labelledby="call-message" className="mx-auto mt-2 max-w-xl">
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-link no-underline hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to booking
      </Link>
      <div className="mt-3 rounded-card border border-line bg-surface p-6 sm:p-8">
        <h1 id="call-message" className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand">{title}</h1>
        <div className="mt-3 space-y-3 text-ink">{children}</div>
        <div className="mt-6">
          <Link href={backHref} className={buttonClassName({ variant: "secondary" })}>Back to booking</Link>
        </div>
      </div>
    </section>
  );
}

/**
 * BOOK-05: the call page for a participant. Inside the join window: the call. Otherwise a
 * friendly message with the times in Pakistan time.
 */
export function CallPage({ view, backHref }: { view: CallView; backHref: string }) {
  const start = formatCallTime(view.startAt);
  const end = formatCallTime(view.endAt);
  const day = formatCallDay(view.startAt);
  const withWhom = view.otherName;

  if (view.state === "cancelled") {
    return (
      <Message title="This session was cancelled" backHref={backHref}>
        <p>There&apos;s no video call for it. Your booking page shows what happens next.</p>
      </Message>
    );
  }
  if (view.state === "ended" || view.state === "after") {
    return (
      <Message title="This session has ended" backHref={backHref}>
        <p>
          {view.sessionName} with {withWhom} was on {day}, {start}–{end} Pakistan time. The video call is closed.
        </p>
      </Message>
    );
  }
  if (view.state === "before") {
    return (
      <Message title="Your video call isn't open yet" backHref={backHref}>
        <p>
          {view.sessionName} with {withWhom} starts at <strong>{start} Pakistan time</strong> on {day}.
        </p>
        <p>The call opens here at {formatCallTime(view.opensAt)}, 10 minutes before the start. This page will open it for you.</p>
        <RefreshAt at={view.opensAt} />
      </Message>
    );
  }
  if (view.legacyMeetingUrl) {
    // Booked before calls moved onto our site: the original link still works.
    return (
      <Message title={`${view.sessionName} with ${withWhom}`} backHref={backHref}>
        <p>This session was booked with an external video link. It opens in a new tab.</p>
        <a href={view.legacyMeetingUrl} target="_blank" rel="noopener noreferrer" className={buttonClassName()}>Open the video call</a>
      </Message>
    );
  }
  return (
    <VideoCall
      bookingId={view.bookingId}
      title={`${view.sessionName} with ${withWhom}`}
      sessionName={view.sessionName}
      detail={`${day} · ${start}–${end} Pakistan time · ${view.durationMinutes} minutes`}
      shortDetail={`With ${withWhom} · ${start}–${end}`}
      backHref={backHref}
      otherLabel={view.role === "mentor" ? "your student" : "your mentor"}
      whatsappHref={CONTACT.whatsappHref}
    />
  );
}
