import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import clsx from "clsx";

import { PageHeader } from "@/components/layout/page-header";
import { isWaitingForParent, NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { BookSlotButton } from "@/features/bookings/components/booking-forms";
import { formatSlot } from "@/features/bookings/components/booking-labels";
import { getAvailableSlots } from "@/features/bookings/server/booking-flow";
import { viewerTimeZone } from "@/features/bookings/server/booking-queries";
import { getMentorProfile, listBookableMentors, listSessionTypes } from "@/features/bookings/server/mentors";
import { hasEntitlement } from "@/features/payments/server/entitlements";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

export const metadata: Metadata = { title: "Book a session", description: "Choose a time with this mentor." };

type Props = { params: Promise<{ mentorId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Booking({ params, searchParams }: Props) {
  const user = await requireUser();
  const waiting = isWaitingForParent(user.status);
  const { mentorId } = await params;
  const query = await searchParams;
  const mentor = (await listBookableMentors()).find((candidate) => candidate.id === mentorId);
  const profile = mentor ? await getMentorProfile(mentorId) : null;
  if (!mentor || !profile) notFound();
  const types = await listSessionTypes();
  const typeId = typeof query.type === "string" && types.some((type) => type._id === query.type) ? query.type : types[0]?._id;
  const sessionType = types.find((type) => type._id === typeId);
  const week = Math.min(8, Math.max(0, Number(query.week ?? 0) || 0));
  const now = getServerDeps().clock.now();
  const from = new Date(now.getTime() + week * 7 * DAY_MS);
  const to = new Date(from.getTime() + 7 * DAY_MS);
  const [slots, timeZone, hasCredit] = await Promise.all([
    sessionType ? getAvailableSlots(mentorId, sessionType, from, to, now) : Promise.resolve([]),
    viewerTimeZone(user.id),
    hasEntitlement(user.id, "mentor_session", now),
  ]);
  const href = (change: Record<string, string | number>) => {
    const next = new URLSearchParams({ ...(typeId ? { type: typeId } : {}), week: String(week), ...Object.fromEntries(Object.entries(change).map(([key, value]) => [key, String(value)])) });
    return `/mentorship/mentors/${mentorId}?${next.toString()}`;
  };
  return (
    <>
      <PageHeader title={mentor.name} description={mentor.headline || "Mentor"} />
      {mentor.bio ? <p className="mt-6 max-w-prose whitespace-pre-line">{mentor.bio}</p> : null}
      <nav aria-label="Session types" className="mt-6 flex flex-wrap gap-2">
        {types.map((type) => (
          <Link key={type._id} href={href({ type: type._id, week: 0 })} aria-current={type._id === typeId ? "true" : undefined} className={clsx("rounded-full px-3 py-1.5 text-sm no-underline", type._id === typeId ? "bg-brand-soft text-brand-strong" : "text-ink-muted hover:bg-canvas")}>
            {type.name} ({type.durationMinutes} min{type.productId ? "" : ", free"})
          </Link>
        ))}
      </nav>
      {hasCredit && sessionType?.productId ? <p className="mt-4 rounded-lg bg-brand-soft px-4 py-3">You have session credits. Booking a paid session uses one, with nothing more to pay.</p> : null}
      <div className="mt-6 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Times in your time zone ({timeZone})</h2>
        <span className="flex gap-3">
          {week > 0 ? <Link href={href({ week: week - 1 })}>Earlier</Link> : null}
          {week < 8 ? <Link href={href({ week: week + 1 })}>Later</Link> : null}
        </span>
      </div>
      {!sessionType ? (
        <p className="mt-4 text-ink-muted">No session types are available yet.</p>
      ) : slots.length === 0 ? (
        <p className="mt-4 text-ink-muted">No free times this week. Try later weeks.</p>
      ) : (
        <>
        {waiting ? <NeedsApprovalNote id="book-approval" className="mt-4" /> : null}
        <ul className="mt-4 flex flex-wrap gap-2">
          {slots.slice(0, 80).map((slot) => (
            <li key={slot.start.toISOString()}>
              <BookSlotButton mentorId={mentorId} sessionTypeId={sessionType._id} startAt={slot.start.toISOString()} label={formatSlot(slot.start.toISOString(), timeZone)} hasCredit={hasCredit} waitingForParent={waiting} describedBy="book-approval" />
            </li>
          ))}
        </ul>
        </>
      )}
      <p className="mt-8"><Link href="/mentorship">Back to mentorship</Link></p>
    </>
  );
}

export default function MentorBookingPage(props: Props) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading times…</p>}>
      <Booking params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
