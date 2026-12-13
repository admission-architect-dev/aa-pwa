import type { Metadata } from "next";

import { SERVICES_DESCRIPTION, SERVICES_TITLE, ServicesPage } from "@/features/content/components/services-pages";
import { SERVICES_PATH } from "@/features/content/constants/services";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({ title: SERVICES_TITLE, description: SERVICES_DESCRIPTION, path: SERVICES_PATH });

/** A3: public services page. /services is the signed-in portal, so this page has its own address. */
export default function StudyAbroadServicesPage() {
  return <ServicesPage />;
}
