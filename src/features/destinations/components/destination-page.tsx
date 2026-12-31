import { ExternalLink, Info } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import clsx from "clsx";

import { ArchImage } from "@/components/ui/arch-image";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { BackgroundVideo } from "@/features/content/components/background-video";
import { Byline } from "@/features/content/components/byline";
import { finderHrefFor } from "@/features/university-finder/finder-link";
import { prefetchFor } from "@/lib/auth/prefetch";

import { PAKISTAN_ATTESTATION } from "../data/destinations";
import type { Destination } from "../data/types";
import { allDestinations, childDestinations, destinationHref, destinationTrail, eligibleTags, getDestination, HUB_PATH, parentDestination } from "../lib";
import { destinationJsonLd } from "../seo";
import { DestinationGuides } from "./destination-guides";
import { BestForLinks, Breadcrumbs, FaqSection, H2, JsonLd, SECTION } from "./shared";

/** Shown under the essentials on every destination page. */
export const RULES_CHANGE_NOTE = "Visa rules and fees change. We check the latest rules with you before you apply.";

/** Drafts only: every published destination has its own circle photo. */
const GENERAL_CIRCLE = { src: "/images/aa-heroM.jpg", alt: "Student holding a notebook on campus", position: "72% 35%" };

function DestinationHero({ destination }: { destination: Destination }) {
  const circle = destination.circleImage ?? GENERAL_CIRCLE;
  return (
    <section aria-labelledby="destination-title" className={clsx(SECTION, "pt-6 pb-16 sm:pt-8 md:pb-20")}>
      <Breadcrumbs items={destinationTrail(destination).map((item, index, trail) => ({ name: item.name, href: index < trail.length - 1 ? item.path : undefined }))} />
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-gold-ink uppercase">Destination guide</p>
          <h1 id="destination-title" className="text-[2.5rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-brand md:text-[clamp(40px,5vw,60px)]">
            {destination.title}
          </h1>
          <p className="max-w-[520px] text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">{destination.intro}</p>
          <Byline updatedAt={destination.dateModified} />
          <div className="flex flex-wrap gap-3">
            <Link href={finderHrefFor(destination.finderCountry)} prefetch={prefetchFor("/university-finder")} className={buttonClassName({ size: "lg" })}>
              {destination.labels.findUniversities}
            </Link>
            <Link href="/contact" className={buttonClassName({ variant: "secondary", size: "lg" })}>
              {destination.labels.talkToExpert}
            </Link>
          </div>
        </div>
        <div className="relative flex justify-center pb-6">
          <ArchImage
            src={destination.heroImage.src}
            alt={destination.heroImage.alt}
            sizes="(min-width: 1024px) 460px, 80vw"
            objectPosition={destination.heroImage.position}
            preload
            className="aspect-[3/4] w-[80%] max-w-[460px]"
          />
          <div className="absolute bottom-0 left-0 size-28 overflow-hidden rounded-full border-[6px] border-white shadow-[0_16px_40px_rgba(15,49,82,0.18)] sm:size-[200px]">
            <Image src={circle.src} alt={circle.alt} fill sizes="200px" className="object-cover" style={{ objectPosition: circle.position }} />
          </div>
        </div>
      </div>
    </section>
  );
}

function DestinationLifeBand({ destination }: { destination: Destination }) {
  const { eyebrow, line, video, photo } = destination.lifeBand;
  return (
    <section aria-label={eyebrow} className="relative isolate flex h-[300px] items-center overflow-hidden bg-brand-strong md:h-[380px]">
      {video ? (
        <BackgroundVideo src={video.src} poster={video.poster} label={`video of ${eyebrow.charAt(0).toLowerCase()}${eyebrow.slice(1)}`} />
      ) : (
        // Decorative: the words over it say what the section is about. Drafts repeat their main photo.
        <Image src={(photo ?? destination.heroImage).src} alt="" fill sizes="100vw" className="-z-10 object-cover" style={{ objectPosition: photo?.position }} />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-[rgba(8,28,48,0.55)]" />
      <div className={clsx(SECTION, "relative w-full")}>
        <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-accent uppercase">{eyebrow}</p>
        <p className="mt-2.5 max-w-[640px] text-[clamp(28px,4vw,48px)] leading-[1.1] font-extrabold text-white">{line}</p>
      </div>
    </section>
  );
}

/** Key facts as a real table: label, figure and the detail behind it. */
function DestinationFacts({ destination }: { destination: Destination }) {
  return (
    <section aria-labelledby="destination-facts-title" className="border-y border-line bg-canvas">
      <div className={clsx(SECTION, "grid gap-8 py-14 lg:grid-cols-3")}>
        <h2 id="destination-facts-title" className={H2}>
          Key facts
        </h2>
        <div className="overflow-hidden rounded-[24px] border border-line bg-surface lg:col-span-2">
          <table className="w-full border-collapse text-left text-[0.9375rem]">
            <caption className="sr-only">Key facts about studying in {destination.name}</caption>
            <tbody className="divide-y divide-line">
              {destination.facts.map((item) => (
                <tr key={item.key}>
                  <th scope="row" className="w-[34%] px-5 py-4 align-top text-[0.875rem] font-bold text-ink-muted">
                    {item.label}
                  </th>
                  <td className="px-5 py-4 align-top">
                    <span className="block text-lg leading-tight font-extrabold text-brand">{item.value}</span>
                    <span className="mt-1 block text-[0.875rem] leading-snug text-ink-muted">{item.note}</span>
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="w-[34%] px-5 py-4 align-top text-[0.875rem] font-bold text-ink-muted">
                  Work while you study
                </th>
                <td className="px-5 py-4 align-top text-lg leading-tight font-extrabold text-brand">{destination.workRights.text}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function DestinationEssentials({ destination }: { destination: Destination }) {
  return (
    <section aria-labelledby="destination-essentials-title" className={clsx(SECTION, "flex flex-col gap-6 pt-16 md:pt-20")}>
      <h2 id="destination-essentials-title" className={H2}>
        Admission and visa essentials
      </h2>
      <ul className="grid gap-4 md:grid-cols-2">
        <Card as="li" className="flex flex-col gap-2 rounded-[18px] p-5 sm:p-6">
          <h3 className="text-lg font-bold text-brand">English requirements</h3>
          <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{destination.englishTest.text}</p>
        </Card>
        {destination.goodToKnow.map((item) => (
          <Card key={item.title} as="li" className="flex flex-col gap-2 rounded-[18px] p-5 sm:p-6">
            <h3 className="text-lg font-bold text-brand">{item.title}</h3>
            <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{item.text}</p>
          </Card>
        ))}
      </ul>
      <p className="flex items-start gap-2 text-sm text-ink-muted">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-link" />
        {RULES_CHANGE_NOTE}
      </p>
    </section>
  );
}

function FromPakistan({ destination }: { destination: Destination }) {
  const { visa, costsPkr } = destination.fromPakistan;
  return (
    <section aria-labelledby="destination-pakistan-title" className={clsx(SECTION, "pt-16 md:pt-20")}>
      <div className="grid gap-8 rounded-[32px] bg-brand px-6 py-10 text-on-brand-muted sm:px-10 sm:py-12 lg:grid-cols-3">
        <div className="flex flex-col gap-3">
          <h2 id="destination-pakistan-title" className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-white sm:text-[2.125rem]">
            Applying from Pakistan
          </h2>
          <p className="leading-relaxed">What to get ready at home before you apply to {destination.name}.</p>
        </div>
        <div className="grid gap-8 sm:grid-cols-2 lg:col-span-2">
          <div className="flex flex-col gap-3">
            <h3 className="text-lg font-bold text-accent">Attest your documents</h3>
            <ul className="flex flex-col gap-3">
              {PAKISTAN_ATTESTATION.map((item) => (
                <li key={item.text} className="leading-relaxed">
                  {item.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-lg font-bold text-accent">Your visa application</h3>
            <ul className="flex flex-col gap-3">
              {visa.map((item) => (
                <li key={item.text} className="leading-relaxed">
                  {item.text}
                </li>
              ))}
            </ul>
          </div>
          {costsPkr.length ? (
            <div className="flex flex-col gap-3 sm:col-span-2">
              <h3 className="text-lg font-bold text-accent">Typical costs in rupees</h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                {costsPkr.map((item) => (
                  <div key={item.label}>
                    <dt className="text-sm">{item.label}</dt>
                    <dd className="text-lg font-extrabold text-white">{item.range}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function DestinationRoute({ destination }: { destination: Destination }) {
  return (
    <section aria-labelledby="destination-route-title" className={clsx(SECTION, "grid gap-12 py-16 md:py-20 lg:grid-cols-3")}>
      <div className="flex flex-col gap-3.5">
        <h2 id="destination-route-title" className={H2}>
          {destination.labels.route}
        </h2>
        <p className="leading-relaxed text-ink-muted">The same path every student follows, with the tools you&apos;ll use at each step.</p>
        <Link href={finderHrefFor(destination.finderCountry)} prefetch={prefetchFor("/university-finder")} className="inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline">
          {destination.labels.findUniversities}
        </Link>
        <Link href="/guides" className="inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline">
          Read our guides
        </Link>
      </div>
      <ol className="flex flex-col gap-3 lg:col-span-2">
        {destination.steps.map((step, index) => (
          <li key={step.title} className="flex items-start gap-4 rounded-[18px] border border-line px-5 py-[18px]">
            <span
              aria-hidden="true"
              className={clsx(
                "inline-flex size-9 shrink-0 items-center justify-center rounded-full font-extrabold",
                index === destination.steps.length - 1 ? "bg-accent text-brand" : "bg-brand text-on-brand",
              )}
            >
              {index + 1}
            </span>
            <div>
              <h3 className="font-bold text-brand">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Only where the cost calculator has data for the country (the UK today). */
function DestinationCostBand({ destination }: { destination: Destination }) {
  if (!destination.costCalculator) return null;
  return (
    <section aria-labelledby="destination-cost-title" className={clsx(SECTION, "pb-16 md:pb-20")}>
      <div className="grid overflow-hidden rounded-[32px] bg-brand md:grid-cols-2">
        <div className="relative min-h-[260px] md:min-h-[340px]">
          <Image src="/images/aa-londonstreet.jpg" alt="Regent Street, London, on a rainy day" fill sizes="(min-width: 768px) 600px, 100vw" className="object-cover" style={{ objectPosition: "50% 60%" }} />
        </div>
        <div className="flex flex-col justify-center gap-[18px] px-6 py-12 sm:px-12 sm:py-14">
          <h2 id="destination-cost-title" className="text-[1.75rem] leading-[1.15] font-extrabold text-white sm:text-[2.125rem]">
            How much will {destination.name} cost you?
          </h2>
          <p className="leading-relaxed text-on-brand-muted">Rent, food, transport and personal spending, worked out for the city centre or suburbs.</p>
          <Link href="/cost-calculator" className={clsx(buttonClassName({ variant: "gold" }), "self-start")}>
            Open the cost calculator
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Hand-picked government and official pages. Never the staff-only `source` or `checked` fields. */
function OfficialPages({ destination }: { destination: Destination }) {
  if (!destination.officialLinks.length) return null;
  return (
    <section aria-labelledby="destination-official-title" className="border-y border-line bg-canvas">
      <div className={clsx(SECTION, "grid gap-8 py-14 lg:grid-cols-3")}>
        <h2 id="destination-official-title" className={H2}>
          Official pages to check before you apply
        </h2>
        <ul className="flex flex-col divide-y divide-line border-y border-line lg:col-span-2">
          {destination.officialLinks.map((link) => (
            <li key={link.url}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-between gap-4 py-3 font-bold text-link underline-offset-2 hover:underline"
              >
                {link.label}
                <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                <span className="sr-only">, opens in a new tab</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * Regional overviews, e.g. Europe, list their published country pages; a country page in a region
 * links back to the overview and to the other countries in it.
 */
function CountriesInRegion({ destination }: { destination: Destination }) {
  const parent = parentDestination(destination);
  const region = parent ?? destination;
  const countries = childDestinations(region.slug).filter((child) => child.slug !== destination.slug);
  if (!parent && !countries.length) return null;
  return (
    <section aria-labelledby="destination-countries-title" className={clsx(SECTION, "flex flex-col gap-6 pb-16 md:pb-20")}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="destination-countries-title" className={H2}>
          {parent ? `More countries in ${parent.name}` : `Countries in ${destination.name}`}
        </h2>
        {parent ? (
          <Link href={destinationHref(parent.slug)} className="inline-flex min-h-11 items-center font-bold text-link underline-offset-2 hover:underline">
            Our guide to studying in {parent.name}
          </Link>
        ) : null}
      </div>
      {countries.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {countries.map((child) => (
            <li key={child.slug}>
              <Link href={destinationHref(child.slug)} className="flex min-h-11 items-center rounded-[18px] border border-line px-5 py-4 font-bold text-brand no-underline hover:border-brand">
                {child.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function CompareWithOthers({ current }: { current: Destination }) {
  const others = allDestinations().filter((destination) => destination.slug !== current.slug);
  const shortlists = eligibleTags().filter((definition) => current.tags.includes(definition.tag));
  return (
    <section aria-labelledby="destination-others-title" className="border-t border-line bg-canvas">
      <div className={clsx(SECTION, "flex flex-col gap-8 py-14 md:py-18")}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="destination-others-title" className="text-[1.625rem] font-extrabold text-brand sm:text-[1.875rem]">
            Compare with other destinations
          </h2>
          <Link href={HUB_PATH} className="inline-flex min-h-11 items-center font-bold text-link underline-offset-2 hover:underline">
            See every destination side by side
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {others.map((destination) => (
            <li key={destination.slug}>
              <Link
                href={destinationHref(destination.slug)}
                className="flex items-center gap-3.5 rounded-[18px] border border-line bg-surface p-2.5 font-bold text-brand no-underline hover:border-brand"
              >
                <Image src={destination.heroImage.src} alt="" width={64} height={64} sizes="64px" className="size-16 shrink-0 rounded-xl object-cover" />
                {destination.title}
              </Link>
            </li>
          ))}
        </ul>
        <BestForLinks tags={shortlists} title={`Shortlists that include ${current.name}`} id="destination-best-for-title" />
      </div>
    </section>
  );
}

/** Study-in destination page (docs/design/screens/Public-Destination.dc.html), one template for every country. */
export function DestinationPage({ destination }: { destination: Destination }) {
  return (
    <>
      <JsonLd data={destinationJsonLd(destination)} />
      <DestinationHero destination={destination} />
      <DestinationLifeBand destination={destination} />
      <DestinationFacts destination={destination} />
      <DestinationEssentials destination={destination} />
      <FromPakistan destination={destination} />
      <DestinationRoute destination={destination} />
      <DestinationCostBand destination={destination} />
      <CountriesInRegion destination={destination} />
      <Suspense fallback={null}>
        <DestinationGuides destination={destination} />
      </Suspense>
      <OfficialPages destination={destination} />
      <FaqSection id="destination-faq-title" title={`Studying in ${destination.name}: questions students ask`} faq={destination.faq} />
      <CompareWithOthers current={destination} />
    </>
  );
}

/** Resolves the route's country (inside <Suspense>, so navigation stays instant) and 404s unknown ones. */
export async function DestinationFromParams({ params }: { params: Promise<{ country: string }> }) {
  const destination = getDestination((await params).country);
  if (!destination) notFound();
  return <DestinationPage destination={destination} />;
}
