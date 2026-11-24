import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SharedChats } from "@/features/support/components/support-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Shared assistant chats", description: "Chats this student chose to share with you." };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { studentId } = await params;
  return <SharedChats user={user} studentId={studentId} />;
}

export default function Page(props: PageProps<"/mentor/students/[studentId]/chats">) {
  return (
    <>
      <PageHeader title="Shared assistant chats" description="Chats this student chose to share with you." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
