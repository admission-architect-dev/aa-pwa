import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { ArticleTable } from "@/features/content/components/article-table";

export const metadata: Metadata = {
  title: "Content Studio",
  description: "Write and publish guides and insights.",
  robots: { index: false, follow: false },
};

export default function StudioPage() {
  return (
    <>
      <PageHeader
        title="Articles"
        description="Write and publish guides and insights."
        actions={
          <Link href="/studio/new" className={buttonClassName()}>
            New article
          </Link>
        }
      />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading articles…</p>}>
        <ArticleTable />
      </Suspense>
    </>
  );
}
