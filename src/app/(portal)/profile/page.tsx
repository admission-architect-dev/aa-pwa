import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { isWaitingForParent } from "@/features/auth/components/needs-approval";
import { AcademicForm, TestScores } from "@/features/profiles/components/academic-form";
import { PersonalDetailsForm, PhotoUploader } from "@/features/profiles/components/personal-details-form";
import { DataExportButton, DeleteAccountForm } from "@/features/profiles/components/privacy-panel";
import { getOwnExportStatus, hasPasswordAccount } from "@/features/profiles/server/privacy";
import { getOwnProfile } from "@/features/profiles/server/profile";
import { requireUser } from "@/lib/auth/require";
import { countryOptions } from "@/lib/countries";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "Profile",
  description: "Your personal details, academic background and test scores.",
};

function Section({ id, title, children, description }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-xl font-bold tracking-tight">
        {title}
      </h2>
      {description ? <p className="mt-1 text-ink-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Parents keep only their personal details and photo: the academic parts are about a student's own plans. */
const PROFILE_DESCRIPTIONS = {
  student: "Your personal details, academic background and test scores.",
  parent: "Your personal details and photo.",
} as const;

async function ProfileContent() {
  const user = await requireUser();
  const now = getServerDeps().clock.now();
  const [profile, exportStatus, hasPassword] = await Promise.all([getOwnProfile(user), getOwnExportStatus(user.id, now), hasPasswordAccount(user.id)]);
  const timeZones = Intl.supportedValuesOf("timeZone");
  const countries = countryOptions();
  const parent = user.role === "parent";
  return (
    <>
      <PageHeader title="Profile" description={parent ? PROFILE_DESCRIPTIONS.parent : PROFILE_DESCRIPTIONS.student} />
      {parent ? null : (
      <div className="mt-6 rounded-card border border-line bg-surface p-4">
        <p className="font-semibold">Your profile is {profile.completeness}% complete</p>
        <div className="mt-2 h-2 rounded-full bg-canvas" role="progressbar" aria-valuenow={profile.completeness} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness">
          <div className="h-2 rounded-full bg-brand" style={{ width: `${profile.completeness}%` }} />
        </div>
        <p className="mt-2 text-sm text-ink-muted">A complete profile helps mentors prepare and makes your university matches better.</p>
      </div>
      )}

      <Section id="photo" title="Photo">
        <PhotoUploader hasPhoto={profile.hasPhoto} waitingForParent={isWaitingForParent(user.status)} />
      </Section>
      <Section id="personal" title="Personal details" description={`Signed in as ${profile.email}.`}>
        <PersonalDetailsForm
          initial={{ name: profile.name, phone: profile.phone, countryCode: profile.countryCode, city: profile.city, timeZone: profile.timeZone, language: profile.language }}
          timeZones={timeZones}
          countries={countries}
        />
      </Section>
      {parent ? null : (
        <>
          <Section id="academic" title="Academic profile">
            <AcademicForm initial={profile.academic} thisYear={now.getUTCFullYear()} countries={countries} />
          </Section>
          <Section id="scores" title="Test scores" description="Mock test results are estimates and never shown as official scores.">
            <TestScores scores={profile.testScores} />
          </Section>
        </>
      )}
      <Section id="your-data" title="Your data">
        <DataExportButton status={exportStatus.status} nextAllowedAt={exportStatus.nextAllowedAt} />
      </Section>
      <Section id="delete-account" title="Delete your account">
        <DeleteAccountForm hasPassword={hasPassword} />
      </Section>
    </>
  );
}

export default function ProfilePage() {
  return (
    <>
      <Suspense
        fallback={
          <>
            <PageHeader title="Profile" />
            <p className="mt-6 text-ink-muted">Loading your profile…</p>
          </>
        }
      >
        <ProfileContent />
      </Suspense>
    </>
  );
}
