import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CareerTestBankAdmin } from "@/features/psychometric/components/career-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Career test statements", description: "The versioned statement bank behind the career test." };

async function Content() {
  await requirePermission("content:manage");
  return <CareerTestBankAdmin />;
}

export default function CareerTestBankPage() {
  return (
    <>
      <PageHeader title="Career test statements" description="New tests use the active version; earlier results keep the version they were scored with." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
