import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import clsx from "clsx";

import { allDestinations, countLabel, destinationHref, destinationsWithTag, eligibleTags, getEligibleTag, hubFaq } from "../lib";
import { listPageJsonLd } from "../seo";
import { BestForLinks, Breadcrumbs, ComparisonTable, FaqSection, FilterChips, H2, JsonLd, SECTION, ToolsSection } from "./shared";

export const HUB_TITLE = "Compare study destinations: costs, visas and work after graduation";

type SearchParams = Record<string, string | string[] | undefined>;

/** The active filter: only a tag that has its own chip counts; anything else shows every destination. */
export function activeFilter(params: SearchParams): string | null {
  const raw = params.filter;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && getEligibleTag(value) ? value : null;
}

function HubHero() {
  const destinations = allDestinations();
  return (
    <section aria-labelledby="hub-title" className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-16")}>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Destinations" }]} />
      <div className="grid items-end gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex flex-col gap-5">
          <h1 id="hub-title" className="text-[2.25rem] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance text-brand md:text-[clamp(40px,4.6vw,56px)]">
            {HUB_TITLE}
          </h1>
          <p className="max-w-[560px] text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">
            Every country runs its own rules for tuition, student visas and working after you graduate. Compare them side by side, then open a destination for the
            full picture, including what students from Pakistan need to do.
          </p>
        </div>
        {/* Postcards: one per destination, from the data. */}
        <ul
          className="flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(76px,1fr))] lg:overflow-visible"
          aria-label="Destination guides"
        >
          {destinations.map((destination) => (
            <li key={destination.slug} className="w-[104px] shrink-0 lg:w-auto">
              <Link href={destinationHref(destination.slug)} className="group flex flex-col items-center gap-2 no-underline">
                <span className="relative block aspect-[104/136] w-full overflow-hidden rounded-[999px_999px_18px_18px]">
                  <Image src={destination.heroImage.src} alt="" fill sizes="120px" className="object-cover transition-transform group-hover:scale-[1.04]" />
                </span>
                <span className="text-sm font-bold text-brand group-hover:underline">{destination.shortName}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Chips, count and table for one filter. Rendered for the request; the unfiltered table is the static fallback. */
export function HubComparison({ active }: { active: string | null }) {
  const tags = eligibleTags();
  const definition = active ? getEligibleTag(active) : null;
  const shown = definition ? destinationsWithTag(definition.tag) : [...allDestinations()];
  return (
    <section aria-labelledby="hub-compare-title" className={clsx(SECTION, "flex flex-col gap-6 pb-16 md:pb-20")}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="hub-compare-title" className={H2}>
          Compare destinations side by side
        </h2>
        <p className="text-sm font-semibold text-ink-muted" aria-live="polite" data-testid="hub-count">
          Showing {countLabel(shown.length)}
        </p>
      </div>
      <FilterChips tags={tags} active={definition?.tag ?? null} />
      <ComparisonTable
        id="hub-table-caption"
        destinations={shown}
        caption={definition ? `Study destinations: ${definition.chip.toLowerCase()}` : "Study destinations compared by intakes, tuition and work rights"}
      />
      <div className="pt-6">
        <BestForLinks tags={tags} title="Shortlists for what matters most to you" id="hub-best-for-title" />
      </div>
    </section>
  );
}

async function HubFiltered({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <HubComparison active={activeFilter(await searchParams)} />;
}

/** /study-in: the destination hub. Every count, chip and row comes from the destination data. */
export function HubPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const faq = hubFaq();
  return (
    <>
      <JsonLd data={listPageJsonLd("Study destinations", allDestinations(), faq)} />
      <HubHero />
      <Suspense fallback={<HubComparison active={null} />}>
        <HubFiltered searchParams={searchParams} />
      </Suspense>
      <ToolsSection />
      <FaqSection id="hub-faq-title" faq={faq} />
    </>
  );
}
