import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { HelpCentre } from "@/features/help/components/help-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Help", description: "Step-by-step guides, terms explained and the quick tour." };

async function Content() {
  const user = await requireUser();
  return <HelpCentre user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Help" description="Step-by-step guides, terms explained and the quick tour." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
