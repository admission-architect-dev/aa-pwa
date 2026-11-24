import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StaffDocuments } from "@/features/document-vault/components/staff-documents";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Student documents" };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("document:manage");
  const { studentId } = await params;
  if (!/^[\w-]{1,64}$/.test(studentId)) notFound();
  return <StaffDocuments user={user} studentId={studentId} />;
}

export default function AdminStudentDocumentsPage(props: PageProps<"/admin/documents/[studentId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
