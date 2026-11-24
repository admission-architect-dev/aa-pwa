import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StaffTickets } from "@/features/support/components/support-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Support questions", description: "Questions students handed over from the assistant." };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("support:manage");
  const query = await searchParams;
  void user;
  const status = (["open", "answered", "closed", "all"] as const).find((value) => value === query.status) ?? "open";
  return <StaffTickets status={status} />;
}

export default function Page(props: PageProps<"/admin/support">) {
  return (
    <>
      <PageHeader title="Support questions" description="Questions students handed over from the assistant." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
