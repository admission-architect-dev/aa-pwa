import { Suspense } from "react";

import { getJoinLink } from "@/features/auth/server/join-link";
import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeDestinations } from "@/features/content/components/home-destinations";
import { HomeFaq } from "@/features/content/components/home-faq";
import { HomeFreeTools, HomeFreeToolsFallback, HomeFreeToolsSection } from "@/features/content/components/home-free-tools";
import { HomeHero } from "@/features/content/components/home-hero";
import { HomeHowItWorks } from "@/features/content/components/home-how-it-works";
import { HomeMadeForYou } from "@/features/content/components/home-made-for-you";
import { HomeMentors } from "@/features/content/components/home-mentors";
import { HomeServices } from "@/features/content/components/home-services";
import { HomeTools } from "@/features/content/components/home-tools";
import { HomeWaitlist } from "@/features/leads/components/home-waitlist";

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
