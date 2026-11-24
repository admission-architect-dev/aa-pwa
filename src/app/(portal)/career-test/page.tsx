import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CareerTestHome } from "@/features/psychometric/components/career-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Career test", description: "Find out which kinds of work you enjoy most, and the careers and subjects that fit." };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  return <CareerTestHome user={user} retake={(await searchParams).retake === "1"} />;
}

export default function CareerTestPage(props: PageProps<"/career-test">) {
  return (
    <>
      <PageHeader title="Career test" description="Find out which kinds of work you enjoy most, and the careers and subjects that fit." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
