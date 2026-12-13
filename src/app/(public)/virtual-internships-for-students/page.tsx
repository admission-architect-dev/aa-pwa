import type { Metadata } from "next";

import { INTERNSHIPS_DESCRIPTION, INTERNSHIPS_TITLE, VirtualInternshipsPage } from "@/features/content/components/services-pages";
import { VIRTUAL_INTERNSHIPS_PATH } from "@/features/content/constants/services";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({ title: INTERNSHIPS_TITLE, absolute: true, description: INTERNSHIPS_DESCRIPTION, path: VIRTUAL_INTERNSHIPS_PATH });

/** A3b: explainer for "virtual internships for school students in Pakistan". */
export default function VirtualInternshipsForStudentsPage() {
  return <VirtualInternshipsPage />;
}
