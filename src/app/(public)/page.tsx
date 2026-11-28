import { Suspense } from "react";

import { getJoinLink } from "@/features/auth/server/join-link";
import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeCapabilities } from "@/features/content/components/home-capabilities";
import { HomeFreeTools, HomeFreeToolsFallback, HomeFreeToolsSection } from "@/features/content/components/home-free-tools";
import { HomeHero } from "@/features/content/components/home-hero";
import { HomeWaitlist } from "@/features/leads/components/home-waitlist";

export default function HomePage() {
  // The waitlist only matters while new accounts are closed (STUDENT_SIGN_UP).
  const { signUpOpen } = getJoinLink();
  return (
    <>
      <HomeHero />
      <HomeCapabilities />
      <HomeFreeToolsSection>
        <Suspense fallback={<HomeFreeToolsFallback />}>
          <HomeFreeTools />
        </Suspense>
      </HomeFreeToolsSection>
      {signUpOpen ? null : <HomeWaitlist />}
      <HomeCallToAction />
    </>
  );
}
