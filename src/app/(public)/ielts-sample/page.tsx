import type { Metadata } from "next";
import { Suspense } from "react";

import { SamplePage } from "@/features/mock-tests/components/sample-page";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Free IELTS Reading practice test",
  description:
    "Take a free 20-minute IELTS Academic Reading sample with 13 questions and see your practice score straight away. Practice only, not an official IELTS result.",
  path: "/ielts-sample",
});

export default function IeltsSamplePage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-content px-4 py-12 text-ink-muted sm:px-6">Loading the test…</p>}>
      <SamplePage />
    </Suspense>
  );
}
