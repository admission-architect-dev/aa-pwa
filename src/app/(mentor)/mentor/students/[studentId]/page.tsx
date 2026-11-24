import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StaffDocuments } from "@/features/document-vault/components/staff-documents";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Student documents" };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { studentId } = await params;
  if (!/^[\w-]{1,64}$/.test(studentId)) notFound();
  return (
    <>
      <p className="mt-4">
        <Link href={`/mentor/students/${studentId}/shortlist`} className="font-semibold text-brand-strong underline">
          University shortlist
        </Link>
        {" · "}
        <Link href={`/mentor/students/${studentId}/applications`} className="font-semibold text-brand-strong underline">
          Applications
        </Link>
        {" · "}
        <Link href={`/mentor/students/${studentId}/career-test`} className="font-semibold text-brand-strong underline">
          Career test
        </Link>
        {" · "}
        <Link href={`/mentor/students/${studentId}/chats`} className="font-semibold text-brand-strong underline">
          Shared chats
        </Link>
      </p>
      <StaffDocuments user={user} studentId={studentId} />
    </>
  );
}

export default function MentorStudentPage(props: PageProps<"/mentor/students/[studentId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Content params={props.params} />
    </Suspense>
  );
}
