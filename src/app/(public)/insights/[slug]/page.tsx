import type { Metadata } from "next";
import { Suspense } from "react";

import { articleMetadata, ArticleView } from "@/features/content/components/article-page";

export async function generateMetadata({ params }: PageProps<"/insights/[slug]">): Promise<Metadata> {
  return articleMetadata("insight", (await params).slug);
}

async function Article({ params }: { params: PageProps<"/insights/[slug]">["params"] }) {
  return <ArticleView type="insight" slug={(await params).slug} />;
}

export default function InsightArticlePage({ params }: PageProps<"/insights/[slug]">) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-content px-4 py-10 text-ink-muted sm:px-6">Loading…</p>}>
      <Article params={params} />
    </Suspense>
  );
}
