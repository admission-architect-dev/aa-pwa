import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";

import type { Destination, TagDefinition } from "../data/types";
import { bestForHref, destinationHref, type Faq, fact, HUB_PATH } from "../lib";
import { prefetchFor } from "@/lib/auth/prefetch";

export const SECTION = "mx-auto max-w-content px-4 sm:px-6";
export const H2 = "text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]";

export { JsonLd } from "@/components/seo/json-ld";

/** `onBrand`: light text for a navy header. */
export function Breadcrumbs({ items, onBrand = false }: { items: readonly { name: string; href?: string }[]; onBrand?: boolean }) {
  return (
    <nav aria-label="Breadcrumb" className={clsx("mb-7 text-sm", onBrand ? "text-on-brand-muted" : "text-ink-muted")}>
      <ol className="flex flex-wrap items-center gap-x-2">
        {items.map((item, index) => (
          <li key={item.name} className="flex items-center gap-x-2">
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {item.href ? (
              <Link
                href={item.href}
                className={clsx("inline-flex min-h-11 items-center underline-offset-2 hover:underline", onBrand ? "text-on-brand focus-visible:outline-accent" : "text-ink-muted hover:text-brand")}
              >
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className={clsx("font-semibold", onBrand ? "text-on-brand-muted" : "text-brand")}>
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Visible FAQ. The FAQPage JSON-LD is built from the same array, so the two always match. */
export function FaqSection({ id, title = "Questions students ask", faq }: { id: string; title?: string; faq: readonly Faq[] }) {
  if (!faq.length) return null;
  return (
    <section aria-labelledby={id} className={clsx(SECTION, "grid gap-10 py-16 md:py-20 lg:grid-cols-3")}>
      <h2 id={id} className={H2}>
        {title}
      </h2>
      <dl className="flex flex-col divide-y divide-line border-y border-line lg:col-span-2" data-faq>
        {faq.map((item) => (
          <div key={item.question} className="flex flex-col gap-2 py-5">
            <dt className="text-lg font-bold text-brand" data-faq-question>
              {item.question}
            </dt>
            <dd className="leading-relaxed text-ink-muted" data-faq-answer>
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ValueCell({ value, note }: { value?: string; note?: string }) {
  if (!value) return <td className="px-4 py-4 align-top text-ink-muted">Ask us</td>;
  return (
    <td className="px-4 py-4 align-top">
      <span className="block font-bold text-brand">{value}</span>
      {note ? <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-muted">{note}</span> : null}
    </td>
  );
}

/**
 * Country-by-country comparison, rendered on the server as a real table. The first column stays
 * in view while the table scrolls sideways on a phone.
 */
export function ComparisonTable({ destinations, caption, id }: { destinations: readonly Destination[]; caption: string; id: string }) {
  return (
    <div className="overflow-x-auto rounded-[24px] border border-line bg-surface shadow-[0_10px_30px_rgba(15,49,82,0.06)]" tabIndex={0} role="region" aria-labelledby={id}>
      <table className="w-full min-w-[900px] border-collapse text-left text-[0.9375rem]">
        <caption id={id} className="sr-only">
          {caption}
        </caption>
        <thead>
          <tr className="border-b border-line bg-canvas text-[0.8125rem] text-ink-muted">
            <th scope="col" className="sticky left-0 z-10 bg-canvas px-4 py-3.5 font-bold">
              Destination
            </th>
            <th scope="col" className="px-4 py-3.5 font-bold">
              Main intakes
            </th>
            <th scope="col" className="px-4 py-3.5 font-bold">
              Typical yearly tuition
            </th>
            <th scope="col" className="px-4 py-3.5 font-bold">
              Work while you study
            </th>
            <th scope="col" className="px-4 py-3.5 font-bold">
              Work after you graduate
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {destinations.map((destination) => {
            const intakes = fact(destination, "intakes");
            const tuition = fact(destination, "tuition");
            const work = fact(destination, "postStudyWork");
            return (
              <tr key={destination.slug} className="group">
                <th scope="row" className="sticky left-0 z-10 min-w-[210px] bg-surface px-4 py-4 align-top font-normal group-hover:bg-canvas">
                  <Link href={destinationHref(destination.slug)} className="flex min-h-11 items-center gap-3 no-underline">
                    <Image
                      src={destination.heroImage.src}
                      alt=""
                      width={44}
                      height={56}
                      sizes="44px"
                      className="h-14 w-11 shrink-0 rounded-[999px_999px_10px_10px] object-cover"
                    />
                    <span className="flex flex-col">
                      <span className="font-extrabold text-brand underline-offset-2 group-hover:underline">{destination.title}</span>
                      <span className="text-[0.8125rem] text-ink-muted">{destination.region}</span>
                    </span>
                  </Link>
                </th>
                <ValueCell value={intakes?.value} note={intakes?.note} />
                <ValueCell value={tuition?.value} note={tuition?.note} />
                <ValueCell value={destination.workRights.text} />
                <ValueCell value={work?.value} note={work?.note} />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Filter chips: real links, so every filter works without JavaScript and crawlers can follow them. */
export function FilterChips({ tags, active }: { tags: readonly TagDefinition[]; active: string | null }) {
  if (!tags.length) return null;
  const chip = "inline-flex min-h-11 items-center rounded-full border px-4 text-[0.9375rem] font-semibold no-underline";
  const on = "border-brand bg-brand text-on-brand";
  const off = "border-line-strong bg-surface text-brand hover:border-brand";
  return (
    <nav aria-label="Filter destinations">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link href={HUB_PATH} scroll={false} aria-current={active === null ? "page" : undefined} className={clsx(chip, active === null ? on : off)}>
            All destinations
          </Link>
        </li>
        {tags.map((definition) => (
          <li key={definition.tag}>
            <Link
              href={`${HUB_PATH}?filter=${definition.tag}`}
              scroll={false}
              aria-current={active === definition.tag ? "page" : undefined}
              className={clsx(chip, active === definition.tag ? on : off)}
            >
              {definition.chip}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Links to the curated "best for" pages. */
export function BestForLinks({ tags, title, id }: { tags: readonly TagDefinition[]; title: string; id: string }) {
  if (!tags.length) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-extrabold text-brand">
        {title}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {tags.map((definition) => (
          <li key={definition.tag}>
            <Link
              href={bestForHref(definition.tag)}
              className="flex h-full min-h-11 items-center rounded-[18px] border border-line bg-surface px-5 py-4 font-bold text-brand no-underline hover:border-brand"
            >
              {definition.h1}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const TOOLS = [
  { href: "/university-finder", title: "University finder", text: "Compare courses and universities that match your grades and budget." },
  { href: "/cost-calculator", title: "Cost calculator", text: "Estimate your monthly living costs as a student in the UK." },
  { href: "/ielts-sample", title: "Free IELTS reading test", text: "Try a timed IELTS reading test and see where you stand." },
  { href: "/mentorship", title: "Mentorship", text: "Book a session with a mentor to plan your applications." },
] as const;

export function ToolsSection() {
  return (
    <section aria-labelledby="hub-tools-title" className="border-y border-line bg-canvas">
      <div className={clsx(SECTION, "flex flex-col gap-8 py-16 md:py-20")}>
        <div className="flex max-w-[640px] flex-col gap-3">
          <h2 id="hub-tools-title" className={H2}>
            Plan your move with our tools
          </h2>
          <p className="leading-relaxed text-ink-muted">Once you have a shortlist, use these to check courses, costs and your English.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <Link href={tool.href} prefetch={prefetchFor(tool.href)} className="flex h-full flex-col gap-2 rounded-[18px] border border-line bg-surface p-5 no-underline hover:border-brand">
                <span className="text-lg font-bold text-brand">{tool.title}</span>
                <span className="text-[0.9375rem] leading-relaxed text-ink-muted">{tool.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
