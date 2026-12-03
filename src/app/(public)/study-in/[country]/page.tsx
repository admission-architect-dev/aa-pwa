import type { Metadata } from "next";
import { Suspense } from "react";

import { DestinationFromParams } from "@/features/content/components/destination-sections";
import { DESTINATION_SLUGS, getDestination } from "@/features/content/constants/destinations";

/** Every destination is prerendered. Cache Components doesn't allow `dynamicParams`, so unknown countries 404 below. */
export function generateStaticParams() {
  return DESTINATION_SLUGS.map((country) => ({ country }));
}

export async function generateMetadata({ params }: PageProps<"/study-in/[country]">): Promise<Metadata> {
  const destination = getDestination((await params).country);
  if (!destination) return {};
  return { title: destination.title, description: destination.intro };
}

export default function StudyInPage({ params }: PageProps<"/study-in/[country]">) {
  return (
    <Suspense fallback={<div className="min-h-[70vh]" />}>
      <DestinationFromParams params={params} />
    </Suspense>
  );
}
