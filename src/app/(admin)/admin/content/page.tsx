import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Content",
  description: "Guides and insights are written and published in the Content Studio.",
};

export default function AdminContentPage() {
  return (
    <>
      <PageHeader title="Content" description="Guides and insights are written and published in the Content Studio." />
      <Link href="/studio" className={`${buttonClassName()} mt-6`}>
        Open Content Studio
      </Link>
    </>
  );
}
