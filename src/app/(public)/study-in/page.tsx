import type { Metadata } from "next";

import { HubPage } from "@/features/destinations/components/hub-page";
import { HUB_PATH } from "@/features/destinations/lib";
import { pageMetadata } from "@/lib/seo/page-metadata";

/** Filtered views (?filter=) share this canonical, so only /study-in is indexed. */
export const metadata: Metadata = pageMetadata({
  title: "Compare study destinations | The Admission Architect",
  absolute: true,
  description:
    "Compare study destinations country by country: intakes, tuition, work rights while you study and work after graduating, plus steps for Pakistani students.",
  path: HUB_PATH,
});

export default function StudyInHubPage({ searchParams }: PageProps<"/study-in">) {
  return <HubPage searchParams={searchParams} />;
}
