import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { AboutPage as AboutSections } from "@/features/content/components/about-sections";
import { FOUNDER } from "@/features/content/constants/founder";
import { personJsonLd, webPageWithBreadcrumbs } from "@/lib/seo/json-ld";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "About us",
  description:
    "Who we are at The Admission Architect: admissions guidance, test preparation, mentoring and real-world experience in one place, to help you plan study abroad.",
  path: "/about",
});

/** About us (docs/design/screens/Public-About.dc.html). */
export default function AboutPage() {
  return (
    <>
      <JsonLd
        data={webPageWithBreadcrumbs({ name: "About us", description: String(metadata.description), path: "/about" }, [
          { name: "Home", path: "/" },
          { name: "About us", path: "/about" },
        ])}
      />
      <JsonLd data={{ "@context": "https://schema.org", ...personJsonLd({ name: FOUNDER.name, jobTitle: FOUNDER.jobTitle, description: FOUNDER.profile, profilePath: FOUNDER.profilePath }) }} />
      <AboutSections />
    </>
  );
}
