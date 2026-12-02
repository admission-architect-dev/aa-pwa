import Image from "next/image";

import { ArchImage } from "@/components/ui/arch-image";
import { SectionHeader } from "@/components/ui/section-header";

const AVATARS = [
  { src: "/images/aa-heroA.jpg", position: "50% 50%" },
  { src: "/images/aa-heroM.jpg", position: "72% 35%" },
  { src: "/images/aa-study.jpg", position: "50% 50%" },
] as const;

export function HomeMadeForYou() {
  return (
    <section aria-labelledby="home-made-title" className="mx-auto grid max-w-content items-center gap-14 px-4 py-16 sm:px-6 md:py-22 lg:grid-cols-2">
      <div className="flex flex-col gap-[22px]">
        <SectionHeader
          id="home-made-title"
          eyebrow="Made for you"
          title="Big decisions feel smaller with the right people beside you."
          intro="Whether it's your first question or your final visa step, you'll always know what comes next, and who to ask."
          className="[&_h2]:sm:text-[2.5rem]"
        />
        <div className="flex items-center gap-3">
          <div className="flex shrink-0">
            {AVATARS.map((avatar, index) => (
              <Image
                key={avatar.src}
                src={avatar.src}
                alt=""
                width={44}
                height={44}
                sizes="44px"
                className={`size-11 rounded-full border-2 border-white object-cover ${index > 0 ? "-ml-2.5" : ""}`}
                style={{ objectPosition: avatar.position }}
              />
            ))}
          </div>
          <p className="text-sm text-ink-muted">Students heading to the UK, USA, Canada, Australia and Europe</p>
        </div>
      </div>
      <div className="flex justify-center pt-6 pr-6 lg:pt-8">
        <ArchImage
          src="/images/aa-heroW.jpg"
          alt="Smiling student on a university campus"
          sizes="(min-width: 1024px) 400px, 75vw"
          objectPosition="50% 30%"
          outline
          className="aspect-[7/10] w-[78%] max-w-[400px]"
        />
      </div>
    </section>
  );
}
