import { CalendarPlus, Video } from "lucide-react";
import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";

import type { BookingVideo } from "../server/booking-queries";
import { formatCallTime } from "./booking-labels";
import { RefreshAt } from "./refresh-at";

type BookingVideoBoxProps = {
  bookingId: string;
  video: BookingVideo;
  /** The internal call page (never a Daily address). */
  callHref: string;
  /** The mentor's view: no "Book another session", and the other person is "your student". */
  forMentor?: boolean;
};

/**
 * BOOK-05: the booking page's video call box. Before the join window: a disabled button with the
 * opening time; inside it: the join card; afterwards: the session has ended.
 */
export function BookingVideoBox({ bookingId, video, callHref, forMentor = false }: BookingVideoBoxProps) {
  const calendar = (
    <a href={`/api/v1/bookings/ics?id=${bookingId}`} className={buttonClassName({ variant: "secondary" })}>
      <CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.8} />
      Add to calendar
    </a>
  );

  if (video.phase === "before") {
    return (
      <section aria-labelledby="video-call" className="mt-6 rounded-card border border-line bg-surface p-5 sm:p-6">
        <h2 id="video-call" className="text-lg font-bold text-brand">Video call</h2>
        <p className="mt-1 text-ink-muted">The call opens 10 minutes before the start, here on our site.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled className="inline-flex min-h-11 cursor-not-allowed items-center justify-center gap-2 rounded-control bg-neutral-soft px-5 text-[0.9375rem] font-bold text-neutral">
            <Video aria-hidden="true" className="size-5" strokeWidth={1.8} />
            Video call opens at {formatCallTime(video.opensAt)}
          </button>
          {calendar}
        </div>
        <RefreshAt at={video.opensAt} />
      </section>
    );
  }

  if (video.phase === "open") {
    return (
      <section aria-labelledby="video-call" className="mt-6 rounded-card border-2 border-accent bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="video-call" className="text-lg font-bold text-brand">Video call</h2>
          <StatusPill tone="success">Open now</StatusPill>
        </div>
        <p className="mt-2 max-w-prose text-ink">
          {forMentor ? "Your student can see when you join." : "Your mentor can see when you join."} Use Chrome or Safari on a phone or laptop.
        </p>
        <div className="mt-4">
          <Link href={callHref} className={buttonClassName({ size: "lg" })}>
            <Video aria-hidden="true" className="size-5" strokeWidth={1.8} />
            Join the video call
          </Link>
        </div>
        <RefreshAt at={video.closesAt} />
      </section>
    );
  }

  return (
    <section aria-labelledby="video-call" className="mt-6 rounded-card border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="video-call" className="text-lg font-bold text-brand">Video call</h2>
        <StatusPill tone="neutral">Completed</StatusPill>
      </div>
      <p className="mt-2 max-w-prose text-ink">
        {forMentor ? "This session has ended. Add your notes and action items below." : "This session has ended. Your mentor's notes will appear here."}
      </p>
      {forMentor ? null : (
        <div className="mt-4">
          <Link href="/mentorship" className={buttonClassName({ variant: "secondary" })}>Book another session</Link>
        </div>
      )}
    </section>
  );
}
