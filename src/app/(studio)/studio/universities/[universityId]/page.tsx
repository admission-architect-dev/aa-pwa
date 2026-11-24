import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { UniversityEditor } from "@/features/university-finder/components/catalogue-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Edit university" };

async function Content({ params, searchParams }: { params: Promise<{ universityId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("university:manage");
  const [{ universityId }, query] = await Promise.all([params, searchParams]);
  const course = typeof query.course === "string" ? query.course : undefined;
  return <UniversityEditor universityId={universityId} basePath="/studio/universities" editCourseId={course} />;
}

export default function EditUniversityPage(props: PageProps<"/studio/universities/[universityId]">) {
  return (
    <>
      <PageHeader title="Edit university" description="Details, internal notes and courses." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
