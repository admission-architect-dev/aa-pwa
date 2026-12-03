import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DestinationPage } from "@/features/content/components/destination-sections";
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

export default async function StudyInPage({ params }: PageProps<"/study-in/[country]">) {
  const destination = getDestination((await params).country);
  if (!destination) notFound();
  return <DestinationPage destination={destination} />;
}
