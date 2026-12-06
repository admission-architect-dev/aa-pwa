import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { MentorProfileForm, RemoveTimeOffButton, TimeOffForm } from "@/features/bookings/components/booking-forms";
import { getMentorProfile } from "@/features/bookings/server/mentors";
import { requirePermission } from "@/lib/auth/require";
import { countryOptions } from "@/lib/countries";
import { getServerDeps } from "@/lib/server-deps";
import { timeZoneOptions } from "@/lib/time/time-zones";

export const metadata: Metadata = { title: "Availability", description: "Your profile, weekly hours and time off." };

async function Availability() {
  const user = await requirePermission("mentor:self");
  const profile = await getMentorProfile(user.id);
  const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: profile?.timeZone ?? "Asia/Karachi" });
  return (
    <div className="mt-6 flex flex-col gap-5">
      {!profile?.listed ? (
        <p role="status" className="flex gap-2 rounded-[18px] border border-warning/30 bg-warning-soft px-4 py-3 font-semibold text-warning">
          <span aria-hidden="true">◷</span>
          <span>Students can&apos;t book you yet. An Admin will show your profile once your hours are set.</span>
        </p>
      ) : null}
      <MentorProfileForm
        initial={{ headline: profile?.headline ?? "", bio: profile?.bio ?? "", destinations: profile?.destinations ?? [], timeZone: profile?.timeZone ?? "Asia/Karachi", weeklyRules: profile?.weeklyRules ?? [] }}
        timeZones={timeZoneOptions(getServerDeps().clock.now(), profile?.timeZone ? [profile.timeZone] : [])}
        countries={countryOptions()}
      />
      <section aria-labelledby="time-off" className="flex flex-col gap-4 rounded-[22px] border border-line bg-surface p-5 sm:p-6">
        <div>
          <h2 id="time-off" className="text-lg font-extrabold text-brand">
            Time off
          </h2>
          <p className="text-sm text-ink-muted">Students can&apos;t book during these times. Sessions already booked are not cancelled.</p>
        </div>
        {profile?.timeOff.length ? (
          <ul className="flex flex-col gap-2">
            {profile.timeOff.map((off) => {
              const label = `${dateFormat.format(off.start)} to ${dateFormat.format(off.end)}`;
              return (
                <li key={off.start.toISOString()} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-2 first:border-0 first:pt-0">
                  <span>
                    {label}
                    {off.note ? <span className="text-ink-muted"> · {off.note}</span> : null}
                  </span>
                  <RemoveTimeOffButton start={off.start.toISOString()} label={label} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-ink-muted">No time off planned.</p>
        )}
        <TimeOffForm />
      </section>
    </div>
  );
}

export default function MentorAvailabilityPage() {
  return (
    <>
      <PageHeader title="Availability" description="Your profile, weekly hours and time off. Students book inside these hours." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Availability />
      </Suspense>
    </>
  );
}
