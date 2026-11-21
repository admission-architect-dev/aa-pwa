import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ArticleList, ArticleListFallback } from "@/features/content/components/article-list";

export const metadata: Metadata = {
  title: "Insights",
  description: "News and analysis on admissions and study destinations.",
  alternates: { canonical: "/insights" },
};

export default function InsightsPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Insights" description="News and analysis on admissions and study destinations." />
      <Suspense fallback={<ArticleListFallback />}>
        <ArticleList type="insight" />
      </Suspense>
    </div>
  );
}
