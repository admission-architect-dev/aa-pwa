import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { GuardianInviteForm } from "@/features/auth/components/guardian-invite-form";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Parent or guardian approval",
  description: "Ask a parent or guardian to approve your account.",
};

/** AUTH-08: only students still waiting for approval get the form. */
async function GuardianStatus() {
  const user = await getCurrentUser();
  if (user?.status !== "pending_guardian_consent") {
    return <p className="text-ink-muted">Your account doesn&apos;t need a parent&apos;s approval.</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-ink">
        Because you&apos;re under 18, a parent or guardian needs to approve your account before you can pay, upload documents, book sessions or join
        internships. You can use free content in the meantime. Enter their email and we&apos;ll send them a link.
      </p>
      <GuardianInviteForm />
    </div>
  );
}

export default function GuardianPage() {
  return (
    <>
      <PageHeader title="Parent or guardian approval" description="Ask a parent or guardian to approve your account." />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <GuardianStatus />
        </Suspense>
      </div>
    </>
  );
}
