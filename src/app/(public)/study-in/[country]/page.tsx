import type { Metadata } from "next";
import { Suspense } from "react";

import { DestinationFromParams } from "@/features/destinations/components/destination-page";
import { allDestinations, destinationHref, getDestination } from "@/features/destinations/lib";

/** Every destination is prerendered. Cache Components doesn't allow `dynamicParams`, so unknown countries 404 below. */
export function generateStaticParams() {
  return allDestinations().map((destination) => ({ country: destination.slug }));
}

export async function generateMetadata({ params }: PageProps<"/study-in/[country]">): Promise<Metadata> {
  const destination = getDestination((await params).country);
  if (!destination) return {};
  return {
    title: { absolute: destination.seo.title },
    description: destination.seo.description,
    alternates: { canonical: destinationHref(destination.slug) },
  };
}

export default function StudyInPage({ params }: PageProps<"/study-in/[country]">) {
  return (
    <Suspense fallback={<div className="min-h-[70vh]" />}>
      <DestinationFromParams params={params} />
    </Suspense>
  );
}
