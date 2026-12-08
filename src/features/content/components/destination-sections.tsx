import { Info } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";

import { ArchImage } from "@/components/ui/arch-image";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { finderHrefFor } from "@/features/university-finder/finder-link";

import { type Destination, DESTINATION_SLUGS, DESTINATIONS, destinationHref, FINDER_COUNTRY, getDestination, RULES_CHANGE_NOTE } from "../constants/destinations";
import { BackgroundVideo } from "./background-video";

const SECTION = "mx-auto max-w-content px-4 sm:px-6";

function DestinationHero({ destination }: { destination: Destination }) {
  return (
    <section aria-labelledby="destination-title" className={clsx(SECTION, "pt-6 pb-16 sm:pt-8 md:pb-20")}>
      <nav aria-label="Breadcrumb" className="mb-7 text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-x-2">
          <li>
            <Link href="/" className="inline-flex min-h-11 items-center text-ink-muted underline-offset-2 hover:text-brand hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <span aria-current="page" className="font-semibold text-brand">
              {destination.title}
            </span>
          </li>
        </ol>
      </nav>
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-gold-ink uppercase">Destination guide</p>
          <h1 id="destination-title" className="text-[2.5rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-brand md:text-[clamp(40px,5vw,60px)]">
            {destination.title}
          </h1>
          <p className="max-w-[520px] text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">{destination.intro}</p>
          <div className="flex flex-wrap gap-3">
            <Link href={finderHrefFor(FINDER_COUNTRY[destination.slug])} className={buttonClassName({ size: "lg" })}>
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
            preload
            className="aspect-[3/4] w-[80%] max-w-[460px]"
          />
          <div className="absolute bottom-0 left-0 size-28 overflow-hidden rounded-full border-[6px] border-white shadow-[0_16px_40px_rgba(15,49,82,0.18)] sm:size-[200px]">
            <Image src="/images/aa-heroM.jpg" alt="Student holding a notebook on campus" fill sizes="200px" className="object-cover" style={{ objectPosition: "72% 35%" }} />
          </div>
        </div>
      </div>
    </section>
  );
}

function DestinationLifeBand({ destination }: { destination: Destination }) {
  const { eyebrow, line, video } = destination.lifeBand;
  return (
    <section aria-label={eyebrow} className="relative isolate flex h-[300px] items-center overflow-hidden bg-brand-strong md:h-[380px]">
      {video ? (
        <BackgroundVideo src={video.src} poster={video.poster} label={`video of ${eyebrow.charAt(0).toLowerCase()}${eyebrow.slice(1)}`} />
      ) : (
        // The postcard photo again, as a still: decorative here (the hero already describes it).
        <Image src={destination.heroImage.src} alt="" fill sizes="100vw" className="-z-10 object-cover" />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-[rgba(8,28,48,0.55)]" />
      <div className={clsx(SECTION, "relative w-full")}>
        <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-accent uppercase">{eyebrow}</p>
        <p className="mt-2.5 max-w-[640px] text-[clamp(28px,4vw,48px)] leading-[1.1] font-extrabold text-white">{line}</p>
      </div>
    </section>
  );
}

function DestinationFacts({ destination }: { destination: Destination }) {
  return (
    <section aria-label="Key facts" className="border-y border-line bg-canvas">
      <dl className={clsx(SECTION, "grid gap-4 py-12 sm:grid-cols-2 lg:grid-cols-5")}>
        {destination.facts.map((fact) => (
          <Card key={fact.label} className="flex flex-col rounded-[18px] p-5">
            <dt className="text-[0.8125rem] font-bold text-ink-muted">{fact.label}</dt>
            <dd className="mt-1.5 text-[1.375rem] leading-tight font-extrabold text-brand">{fact.value}</dd>
            <dd className="mt-1 text-[0.8125rem] leading-snug text-ink-muted">{fact.note}</dd>
          </Card>
        ))}
      </dl>
    </section>
  );
}

function DestinationGoodToKnow({ destination }: { destination: Destination }) {
  if (!destination.goodToKnow?.length) return null;
  return (
    <section aria-labelledby="destination-good-title" className={clsx(SECTION, "flex flex-col gap-6 pt-16 md:pt-20")}>
      <h2 id="destination-good-title" className="text-[1.75rem] font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]">
        Good to know
      </h2>
      <ul className="grid gap-4 md:grid-cols-2">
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

function DestinationRoute({ destination }: { destination: Destination }) {
  return (
    <section aria-labelledby="destination-route-title" className={clsx(SECTION, "grid gap-12 py-16 md:py-20 lg:grid-cols-3")}>
      <div className="flex flex-col gap-3.5">
        <h2 id="destination-route-title" className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]">
          {destination.labels.route}
        </h2>
        <p className="leading-relaxed text-ink-muted">The same path every student follows, with the tools you&apos;ll use at each step.</p>
        <Link href="/guides" className="inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline">
          Read our guides <span aria-hidden="true">&nbsp;→</span>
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

/** Only where the cost calculator has data for the country (the UK today). Copy from the mockup. */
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
          <p className="leading-relaxed text-on-brand-muted">Tuition, rent, food and the visa funds you need to show, worked out for your city.</p>
          <Link href="/cost-calculator" className={clsx(buttonClassName({ variant: "gold" }), "self-start")}>
            Open the cost calculator
          </Link>
        </div>
      </div>
    </section>
  );
}

function OtherDestinations({ current }: { current: Destination }) {
  const others = DESTINATION_SLUGS.filter((slug) => slug !== current.slug).map((slug) => DESTINATIONS[slug]);
  return (
    <section aria-labelledby="destination-others-title" className="border-t border-line bg-canvas">
      <div className={clsx(SECTION, "flex flex-col gap-7 py-14 md:py-18")}>
        <h2 id="destination-others-title" className="text-[1.625rem] font-extrabold text-brand sm:text-[1.875rem]">
          Other destinations
        </h2>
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
      </div>
    </section>
  );
}

/** Study-in destination page (docs/design/screens/Public-Destination.dc.html), one template for every country. */
export function DestinationPage({ destination }: { destination: Destination }) {
  return (
    <>
      <DestinationHero destination={destination} />
      <DestinationLifeBand destination={destination} />
      <DestinationFacts destination={destination} />
      <DestinationGoodToKnow destination={destination} />
      <DestinationRoute destination={destination} />
      <DestinationCostBand destination={destination} />
      <OtherDestinations current={destination} />
    </>
  );
}

/** Resolves the route's country (inside <Suspense>, so navigation stays instant) and 404s unknown ones. */
export async function DestinationFromParams({ params }: { params: Promise<{ country: string }> }) {
  const destination = getDestination((await params).country);
  if (!destination) notFound();
  return <DestinationPage destination={destination} />;
}
