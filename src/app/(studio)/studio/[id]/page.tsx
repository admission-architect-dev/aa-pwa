import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageHeader } from "@/components/layout/page-header";
import { ArticleEditor } from "@/features/content/components/article-editor";
import { requireContentEditor } from "@/features/content/components/require-editor";
import { getStudioArticle } from "@/features/content/server/article-admin";
import { destinationOptions } from "@/features/destinations/lib";

export const metadata: Metadata = {
  title: "Edit article",
  robots: { index: false, follow: false },
};

async function Editor({ params }: { params: PageProps<"/studio/[id]">["params"] }) {
  await requireContentEditor();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const detail = await getStudioArticle(id.data);
  if (!detail) notFound();
  return (
    <>
      <PageHeader title={detail.article.draft.title} />
      <ArticleEditor initial={detail} destinations={destinationOptions()} />
    </>
  );
}

export default function EditArticlePage({ params }: PageProps<"/studio/[id]">) {
  return (
    <Suspense fallback={<p className="text-ink-muted">Loading article…</p>}>
      <Editor params={params} />
    </Suspense>
  );
}
