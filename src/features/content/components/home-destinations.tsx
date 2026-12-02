import Image from "next/image";

import { SectionHeader } from "@/components/ui/section-header";

/**
 * Destination postcards. Not links yet: the /study-in/[country] pages come in a later task
 * (decision 2026-12-02: no dead links). Turn each into a Link when its page exists.
 */
const DESTINATIONS = [
  { name: "Study in the UK", src: "/images/aa-uk.jpg", alt: "Big Ben, London" },
  { name: "Study in the USA", src: "/images/aa-us.jpg", alt: "New York skyline" },
  { name: "Study in Canada", src: "/images/aa-ca.jpg", alt: "CN Tower, Toronto" },
  { name: "Study in Australia", src: "/images/aa-au.jpg", alt: "Sydney Harbour Bridge" },
  { name: "Study in Europe", src: "/images/aa-eu.jpg", alt: "Brandenburg Gate, Berlin" },
] as const;

export function HomeDestinations() {
  return (
    <section aria-labelledby="home-destinations-title" className="border-y border-line bg-canvas">
      <div className="mx-auto flex max-w-content flex-col gap-9 px-4 py-16 sm:px-6 md:py-20">
        <SectionHeader id="home-destinations-title" eyebrow="Where will you study?" title="Pick a destination. We'll map the route." />
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-[18px]">
          {DESTINATIONS.map((destination) => (
            <li key={destination.name} className="flex flex-col gap-3 rounded-[20px] bg-surface p-2.5 shadow-[0_10px_30px_rgba(15,49,82,0.08)]">
              <div className="relative h-[200px] overflow-hidden rounded-[14px] sm:h-[230px]">
                <Image src={destination.src} alt={destination.alt} fill sizes="(min-width: 1200px) 220px, (min-width: 640px) 45vw, 100vw" className="object-cover" />
              </div>
              <p className="px-2 pb-2.5 text-[1.0625rem] font-extrabold text-brand">{destination.name}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
