import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ArticleList, ArticleListFallback } from "@/features/content/components/article-list";

export const metadata: Metadata = {
  title: "Guides",
  description: "Step-by-step guides to studying abroad: choosing a destination, costs, tests and visas.",
  alternates: { canonical: "/guides" },
};

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Guides" description="Step-by-step guides to studying abroad: choosing a destination, costs, tests and visas." />
      <Suspense fallback={<ArticleListFallback />}>
        <ArticleList type="guide" />
      </Suspense>
    </div>
  );
}
