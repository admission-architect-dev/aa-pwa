import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PartnerHome } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Partner dashboard", description: "Your organisation, supervisors and safeguarding." };

async function Content() {
  const user = await requireUser(); // the partner layout limits this area to partner accounts
  return <PartnerHome user={user}  />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Partner dashboard" description="Your organisation, supervisors and safeguarding." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
