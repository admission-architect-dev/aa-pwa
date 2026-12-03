import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StaffDocuments } from "@/features/document-vault/components/staff-documents";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Student documents" };

const SECTIONS = [
  { path: "shortlist", label: "University shortlist" },
  { path: "applications", label: "Applications" },
  { path: "career-test", label: "Career test" },
  { path: "chats", label: "Shared chats" },
] as const;

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { studentId } = await params;
  if (!/^[\w-]{1,64}$/.test(studentId)) notFound();
  return (
    <>
      <nav aria-label="This student" className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {SECTIONS.map((section) => (
            <li key={section.path}>
              <Link
                href={`/mentor/students/${studentId}/${section.path}`}
                className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand"
              >
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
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
