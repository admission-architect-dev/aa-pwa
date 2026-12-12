import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { JsonLd } from "@/components/seo/json-ld";
import { ArticleList, ArticleListFallback } from "@/features/content/components/article-list";
import { webPageWithBreadcrumbs } from "@/lib/seo/json-ld";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Study abroad guides",
  description:
    "Step-by-step study abroad guides from The Admission Architect: choosing a destination, planning your costs, preparing for English tests and applying for a visa.",
  path: "/guides",
});

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <JsonLd
        data={webPageWithBreadcrumbs({ name: "Guides", description: String(metadata.description), path: "/guides" }, [
          { name: "Home", path: "/" },
          { name: "Guides", path: "/guides" },
        ])}
      />
      <PageHeader title="Guides" description="Step-by-step guides to studying abroad: choosing a destination, costs, tests and visas." />
      <Suspense fallback={<ArticleListFallback />}>
        <ArticleList type="guide" />
      </Suspense>
    </div>
  );
}
