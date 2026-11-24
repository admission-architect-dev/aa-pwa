import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StudentInternshipsHome } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Internships", description: "Remote, project-based internships with real organisations, and a certificate universities can check." };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const query = await searchParams;
  const pick = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  return <StudentInternshipsHome user={user} filter={{ field: pick("field"), maxWeeks: pick("maxWeeks") }} />;
}

export default function Page(props: PageProps<"/internships">) {
  return (
    <>
      <PageHeader title="Internships" description="Remote, project-based internships with real organisations, and a certificate universities can check." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
