import type { Metadata } from "next";
import { Suspense } from "react";

import { BestForFromParams } from "@/features/destinations/components/best-for-page";
import { bestForHref, eligibleTags, getEligibleTag } from "@/features/destinations/lib";

/** Only tags with enough destinations get a page; any other tag 404s. */
export function generateStaticParams() {
  return eligibleTags().map((definition) => ({ tag: definition.tag }));
}

export async function generateMetadata({ params }: PageProps<"/study-in/best-for/[tag]">): Promise<Metadata> {
  const definition = getEligibleTag((await params).tag);
  if (!definition) return {};
  return {
    title: { absolute: definition.seo.title },
    description: definition.seo.description,
    alternates: { canonical: bestForHref(definition.tag) },
  };
}

export default function BestForRoute({ params }: PageProps<"/study-in/best-for/[tag]">) {
  return (
    <Suspense fallback={<div className="min-h-[70vh]" />}>
      <BestForFromParams params={params} />
    </Suspense>
  );
}
