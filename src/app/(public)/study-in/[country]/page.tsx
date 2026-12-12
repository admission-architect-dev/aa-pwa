import type { Metadata } from "next";
import { Suspense } from "react";

import { DestinationFromParams } from "@/features/destinations/components/destination-page";
import { allDestinations, destinationHref, getDestination } from "@/features/destinations/lib";
import { pageMetadata } from "@/lib/seo/page-metadata";

/** Every destination is prerendered. Cache Components doesn't allow `dynamicParams`, so unknown countries 404 below. */
export function generateStaticParams() {
  return allDestinations().map((destination) => ({ country: destination.slug }));
}

export async function generateMetadata({ params }: PageProps<"/study-in/[country]">): Promise<Metadata> {
  const destination = getDestination((await params).country);
  if (!destination) return {};
  return pageMetadata({
    title: destination.seo.title,
    absolute: true,
    description: destination.seo.description,
    path: destinationHref(destination.slug),
    modifiedTime: destination.dateModified,
  });
}

export default function StudyInPage({ params }: PageProps<"/study-in/[country]">) {
  return (
    <Suspense fallback={<div className="min-h-[70vh]" />}>
      <DestinationFromParams params={params} />
    </Suspense>
  );
}
