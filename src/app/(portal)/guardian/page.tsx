import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { GuardianApprovalView } from "@/features/auth/components/guardian-approval-view";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Parent or guardian approval",
  description: "Ask a parent or guardian to approve your account.",
};

/** AUTH-08: only students still waiting for approval get the ask and the form. */
async function GuardianStatus() {
  const user = await getCurrentUser();
  return <GuardianApprovalView waiting={user?.status === "pending_guardian_consent"} />;
}

export default function GuardianPage() {
  return (
    <>
      <PageHeader title="Parent or guardian approval" />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <GuardianStatus />
        </Suspense>
      </div>
    </>
  );
}
