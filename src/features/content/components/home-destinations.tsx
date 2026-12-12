import Image from "next/image";
import Link from "next/link";

import { SectionHeader } from "@/components/ui/section-header";

import { allDestinations, destinationHref, HUB_PATH } from "@/features/destinations/lib";

/** Destination postcards, each linking to its /study-in page. */
export function HomeDestinations() {
  return (
    <section aria-labelledby="home-destinations-title" className="border-y border-line bg-canvas">
      <div className="mx-auto flex max-w-content flex-col gap-9 px-4 py-16 sm:px-6 md:py-20">
        <SectionHeader id="home-destinations-title" eyebrow="Where will you study?" title="Pick a destination. We'll map the route." />
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-[18px]">
          {allDestinations().map((destination) => {
            return (
              <li key={destination.slug}>
                <Link
                  href={destinationHref(destination.slug)}
                  className="group flex h-full flex-col gap-3 rounded-[20px] bg-surface p-2.5 no-underline shadow-[0_10px_30px_rgba(15,49,82,0.08)] transition-shadow hover:shadow-[0_14px_36px_rgba(15,49,82,0.16)]"
                >
                  <span className="relative block h-[200px] overflow-hidden rounded-[14px] sm:h-[230px]">
                    {/* The link text names the destination; the photo is decorative here. */}
                    <Image src={destination.heroImage.src} alt="" fill sizes="(min-width: 1200px) 220px, (min-width: 640px) 45vw, 100vw" className="object-cover" />
                  </span>
                  <span className="flex items-center justify-between px-2 pb-2.5">
                    <span className="text-[1.0625rem] font-extrabold text-brand">{destination.title}</span>
                    <span aria-hidden="true" className="font-extrabold text-gold-ink transition-transform group-hover:translate-x-0.5">
                      →
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <Link href={HUB_PATH} className="inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline">
          Compare destinations side by side
        </Link>
      </div>
    </section>
  );
}
