import type { Metadata } from "next";

import { AboutPage as AboutSections } from "@/features/content/components/about-sections";

export const metadata: Metadata = {
  title: "About us",
  description:
    "We bring expert admissions guidance, test preparation, mentoring and real-world experience into one platform, so every ambitious student can plan their future with confidence.",
};

/** About us (docs/design/screens/Public-About.dc.html). */
export default function AboutPage() {
  return <AboutSections />;
}
