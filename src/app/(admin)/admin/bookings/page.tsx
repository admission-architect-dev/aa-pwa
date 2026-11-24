import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { MentorListedToggle, SessionTypeForm, SessionTypeToggle } from "@/features/bookings/components/booking-forms";
import { BookingList } from "@/features/bookings/components/booking-list";
import { listAllBookings } from "@/features/bookings/server/booking-queries";
import { listMentorsForAdmin, listSessionTypes } from "@/features/bookings/server/mentors";
import { listProducts } from "@/features/payments/server/catalog";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Bookings", description: "All mentorship bookings across the platform." };

async function AdminBookings() {
  await requirePermission("booking:manage");
  const [bookings, mentors, types, products] = await Promise.all([
    listAllBookings(null),
    listMentorsForAdmin(),
    listSessionTypes({ includeInactive: true }),
    listProducts(getServerDeps().clock.now()),
  ]);
  const sessionProducts = products.filter((product) => product.type === "session").map((product) => ({ id: product.id, name: product.name }));
  return (
    <div className="mt-6 flex flex-col gap-12">
      <section aria-labelledby="all-bookings">
        <h2 id="all-bookings" className="text-xl font-bold tracking-tight">Recent bookings</h2>
        <BookingList bookings={bookings} basePath="/admin/bookings" timeZone="Asia/Karachi" empty="No bookings yet." />
      </section>
      <section aria-labelledby="mentors">
        <h2 id="mentors" className="text-xl font-bold tracking-tight">Mentors</h2>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {mentors.map((mentor) => (
            <li key={mentor.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block font-semibold">{mentor.name}</span>
                <span className="block text-sm text-ink-muted">{mentor.email} · {mentor.rules} weekly time block(s) · {mentor.listed ? "shown to students" : "hidden"}</span>
              </span>
              <MentorListedToggle mentorId={mentor.id} listed={mentor.listed} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="types">
        <h2 id="types" className="text-xl font-bold tracking-tight">Session types</h2>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {types.map((type) => (
            <li key={type._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block font-semibold">{type.name}{type.active ? "" : " (off)"}</span>
                <span className="block text-sm text-ink-muted">
                  {type.durationMinutes} min · gaps {type.bufferBeforeMinutes}/{type.bufferAfterMinutes} min · {type.minNoticeHours} h notice · up to {type.maxAdvanceDays} days ahead · {type.productId ? "paid" : "free"}
                </span>
              </span>
              <SessionTypeToggle sessionTypeId={type._id} active={type.active} />
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-card border border-line bg-surface p-4">
          <h3 className="mb-3 font-semibold">New session type</h3>
          <p className="mb-3 text-sm text-ink-muted">Paid types need a session product (in Payments, Products and coupons) that gives one mentor session credit.</p>
          <SessionTypeForm products={sessionProducts} />
        </div>
      </section>
    </div>
  );
}

export default function AdminBookingsPage() {
  return (
    <>
      <PageHeader title="Bookings" description="All mentorship bookings, mentors and session types." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <AdminBookings />
      </Suspense>
    </>
  );
}
