import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { JsonLd } from "@/components/seo/json-ld";
import { ArticleList, ArticleListFallback } from "@/features/content/components/article-list";
import { webPageWithBreadcrumbs } from "@/lib/seo/json-ld";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Study abroad insights and news",
  description:
    "News and analysis on university admissions, student visas and study destinations, written by The Admission Architect to help you plan your next step abroad.",
  path: "/insights",
});

export default function InsightsPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <JsonLd
        data={webPageWithBreadcrumbs({ name: "Insights", description: String(metadata.description), path: "/insights" }, [
          { name: "Home", path: "/" },
          { name: "Insights", path: "/insights" },
        ])}
      />
      <PageHeader title="Insights" description="News and analysis on admissions and study destinations." />
      <Suspense fallback={<ArticleListFallback />}>
        <ArticleList type="insight" />
      </Suspense>
    </div>
  );
}
