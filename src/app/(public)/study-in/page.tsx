import type { Metadata } from "next";

import { HubPage } from "@/features/destinations/components/hub-page";
import { HUB_PATH } from "@/features/destinations/lib";

/** Filtered views (?filter=) share this canonical, so only /study-in is indexed. */
export const metadata: Metadata = {
  title: { absolute: "Compare study destinations | The Admission Architect" },
  description:
    "Compare study destinations country by country: intakes, tuition, work rights while you study and work after graduating, plus steps for Pakistani students.",
  alternates: { canonical: HUB_PATH },
};

export default function StudyInHubPage({ searchParams }: PageProps<"/study-in">) {
  return <HubPage searchParams={searchParams} />;
}
