import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { HelpManager } from "@/features/help/components/help-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Help guides and tips", description: "Upload guide versions and edit the in-app tips." };

async function Content() {
  const user = await requirePermission("content:manage");
  void user;
  return <HelpManager />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Help guides and tips" description="Upload guide versions and edit the in-app tips." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
