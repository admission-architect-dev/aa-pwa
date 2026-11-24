import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StudentApplication } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Your application", description: "Where your application stands." };

async function Content({ params }: { params: Promise<{ applicationId: string }> }) {
  const user = await requireUser();
  const { applicationId } = await params;
  return <StudentApplication user={user} applicationId={applicationId} />;
}

export default function Page(props: PageProps<"/internships/applications/[applicationId]">) {
  return (
    <>
      <PageHeader title="Your application" description="Where your application stands." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
