import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeCapabilities } from "@/features/content/components/home-capabilities";
import { HomeHero } from "@/features/content/components/home-hero";
import { HomeWaitlist } from "@/features/leads/components/home-waitlist";

export default function HomePage() {
  return (
    <>
      <HomeHero />
      <HomeCapabilities />
      <HomeWaitlist />
      <HomeCallToAction />
    </>
  );
}
