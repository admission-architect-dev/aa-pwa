import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { NewArticleForm } from "@/features/content/components/new-article-form";
import { requireContentEditor } from "@/features/content/components/require-editor";

export const metadata: Metadata = {
  title: "New article",
  robots: { index: false, follow: false },
};

async function GuardedForm() {
  await requireContentEditor();
  return <NewArticleForm />;
}

export default function NewArticlePage() {
  return (
    <>
      <PageHeader title="New article" description="Start with a title. You can write the rest next." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <GuardedForm />
      </Suspense>
    </>
  );
}
