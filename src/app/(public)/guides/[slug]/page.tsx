import type { Metadata } from "next";
import { Suspense } from "react";

import { articleMetadata, ArticleView } from "@/features/content/components/article-page";

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  return articleMetadata("guide", (await params).slug);
}

async function Article({ params }: { params: PageProps<"/guides/[slug]">["params"] }) {
  return <ArticleView type="guide" slug={(await params).slug} />;
}

export default function GuideArticlePage({ params }: PageProps<"/guides/[slug]">) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-content px-4 py-10 text-ink-muted sm:px-6">Loading…</p>}>
      <Article params={params} />
    </Suspense>
  );
}
