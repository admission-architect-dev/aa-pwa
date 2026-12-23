import type { Metadata } from "next";
import { Suspense } from "react";

import { getJoinLink } from "@/features/auth/server/join-link";
import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeDestinations } from "@/features/content/components/home-destinations";
import { HomeFaq } from "@/features/content/components/home-faq";
import { HomeFreeTools, HomeFreeToolsFallback, HomeFreeToolsSection } from "@/features/content/components/home-free-tools";
import { HomeHero } from "@/features/content/components/home-hero";
import { HomeHowItWorks } from "@/features/content/components/home-how-it-works";
import { HomeInternships } from "@/features/content/components/home-internships";
import { HomeMadeForYou } from "@/features/content/components/home-made-for-you";
import { HomeMentors } from "@/features/content/components/home-mentors";
import { HomeServices } from "@/features/content/components/home-services";
import { HomeTools } from "@/features/content/components/home-tools";
import { HomeWaitlist } from "@/features/leads/components/home-waitlist";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Study abroad guidance and tools | The Admission Architect",
  absolute: true,
  description:
    "Plan your study abroad with The Admission Architect: compare destinations, estimate living costs, take a free IELTS reading test and talk to a mentor.",
  path: "/",
});

/** Home page (docs/design/screens/A-Home.dc.html). */
export default function HomePage() {
  // The waitlist only matters while new accounts are closed (STUDENT_SIGN_UP).
  const { signUpOpen } = getJoinLink();
  return (
    <>
      <HomeHero />
      <HomeMadeForYou />
      <HomeDestinations />
      <HomeHowItWorks />
      <HomeInternships />
      <HomeTools>
        <HomeFreeToolsSection>
          <Suspense fallback={<HomeFreeToolsFallback />}>
            <HomeFreeTools />
          </Suspense>
        </HomeFreeToolsSection>
      </HomeTools>
      <HomeMentors />
      <HomeServices />
      <HomeFaq />
      {signUpOpen ? null : <HomeWaitlist />}
      <HomeCallToAction />
    </>
  );
}
