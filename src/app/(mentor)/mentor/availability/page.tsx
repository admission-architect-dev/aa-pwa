import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { MentorProfileForm, RemoveTimeOffButton, TimeOffForm } from "@/features/bookings/components/booking-forms";
import { getMentorProfile } from "@/features/bookings/server/mentors";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Availability", description: "Your profile, weekly hours and time off." };

async function Availability() {
  const user = await requirePermission("mentor:self");
  const profile = await getMentorProfile(user.id);
  const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: profile?.timeZone ?? "Asia/Karachi" });
  return (
    <div className="mt-6 flex flex-col gap-10">
      {!profile?.listed ? <p className="rounded-lg bg-brand-soft px-4 py-3">Students can&apos;t book you yet. An Admin will show your profile once your hours are set.</p> : null}
      <section aria-labelledby="profile">
        <h2 id="profile" className="mb-4 text-xl font-bold tracking-tight">Profile and weekly hours</h2>
        <MentorProfileForm
          initial={{ headline: profile?.headline ?? "", bio: profile?.bio ?? "", destinations: profile?.destinations ?? [], timeZone: profile?.timeZone ?? "Asia/Karachi", weeklyRules: profile?.weeklyRules ?? [] }}
          timeZones={Intl.supportedValuesOf("timeZone")}
        />
      </section>
      <section aria-labelledby="time-off">
        <h2 id="time-off" className="mb-4 text-xl font-bold tracking-tight">Time off</h2>
        <p className="mb-3 text-ink-muted">Students can&apos;t book during these times. Sessions already booked are not cancelled.</p>
        {profile?.timeOff.length ? (
          <ul className="mb-4 divide-y divide-line rounded-card border border-line bg-surface">
            {profile.timeOff.map((off) => (
              <li key={off.start.toISOString()} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
                <span>{dateFormat.format(off.start)} to {dateFormat.format(off.end)}{off.note ? `: ${off.note}` : ""}</span>
                <RemoveTimeOffButton start={off.start.toISOString()} />
              </li>
            ))}
          </ul>
        ) : null}
        <TimeOffForm />
      </section>
    </div>
  );
}

export default function MentorAvailabilityPage() {
  return (
    <>
      <PageHeader title="Availability" description="Your profile, weekly hours and time off." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Availability />
      </Suspense>
    </>
  );
}
