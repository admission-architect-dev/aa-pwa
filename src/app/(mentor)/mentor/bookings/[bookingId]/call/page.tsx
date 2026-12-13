import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CallPage } from "@/features/bookings/components/call-page";
import { getCallView } from "@/features/bookings/server/booking-video";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Video call", description: "The session's video call." };

async function Call({ params }: { params: Promise<{ bookingId: string }> }) {
  const user = await requireUser();
  const { bookingId } = await params;
  // BOOK-05 / RBAC-02: only this booking's mentor; anyone else gets a 404.
  const view = await getCallView(user, bookingId, getServerDeps().clock.now());
  if (!view || view.role !== "mentor") notFound();
  return <CallPage view={view} backHref={`/mentor/bookings/${view.bookingId}`} />;
}

export default function MentorCallPage(props: PageProps<"/mentor/bookings/[bookingId]/call">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Call params={props.params} />
    </Suspense>
  );
}
