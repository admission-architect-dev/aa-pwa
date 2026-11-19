import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeCapabilities } from "@/features/content/components/home-capabilities";
import { HomeHero } from "@/features/content/components/home-hero";

export default function HomePage() {
  return (
    <>
      <HomeHero />
      <HomeCapabilities />
      <HomeCallToAction />
    </>
  );
}
