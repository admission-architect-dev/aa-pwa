import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";

import type { TagDefinition } from "../data/types";
import { bestForFaq, countLabel, destinationHref, destinationsWithTag, eligibleTags, getEligibleTag, HUB_PATH } from "../lib";
import { listPageJsonLd } from "../seo";
import { BestForLinks, Breadcrumbs, ComparisonTable, FaqSection, H2, JsonLd, SECTION } from "./shared";

/** /study-in/best-for/<tag>: a curated, indexable shortlist. Only exists for tags with enough destinations. */
export function BestForPage({ definition }: { definition: TagDefinition }) {
  const destinations = destinationsWithTag(definition.tag);
  const faq = bestForFaq(definition, destinations);
  const others = eligibleTags().filter((other) => other.tag !== definition.tag);
  return (
    <>
      <JsonLd data={listPageJsonLd(definition.h1, destinations, faq)} />
      <section aria-labelledby="best-for-title" className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-14")}>
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Destinations", href: HUB_PATH }, { name: definition.chip }]} />
        <div className="flex max-w-[760px] flex-col gap-5">
          <h1 id="best-for-title" className="text-[2.25rem] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance text-brand md:text-[clamp(40px,4.6vw,56px)]">
            {definition.h1}
          </h1>
          <p className="text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">{definition.intro}</p>
        </div>
      </section>

      <section aria-labelledby="best-for-compare-title" className={clsx(SECTION, "flex flex-col gap-6 pb-16 md:pb-20")}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="best-for-compare-title" className={H2}>
            How they compare
          </h2>
          <p className="text-sm font-semibold text-ink-muted" data-testid="best-for-count">
            {countLabel(destinations.length)}
          </p>
        </div>
        <ComparisonTable id="best-for-table-caption" destinations={destinations} caption={definition.h1} />
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {destinations.map((destination) => (
            <li key={destination.slug}>
              <Link href={destinationHref(destination.slug)} className="inline-flex min-h-11 items-center font-bold text-link underline-offset-2 hover:underline">
                Read the full {destination.title} guide
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <FaqSection id="best-for-faq-title" faq={faq} />

      <section aria-label="More ways to compare" className="border-t border-line bg-canvas">
        <div className={clsx(SECTION, "flex flex-col gap-8 py-14")}>
          <BestForLinks tags={others} title="More shortlists" id="best-for-more-title" />
          <Link href={HUB_PATH} className="inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline">
            Compare every destination
          </Link>
        </div>
      </section>
    </>
  );
}

/** Resolves the route's tag inside <Suspense>; tags without enough destinations 404. */
export async function BestForFromParams({ params }: { params: Promise<{ tag: string }> }) {
  const definition = getEligibleTag((await params).tag);
  if (!definition) notFound();
  return <BestForPage definition={definition} />;
}
