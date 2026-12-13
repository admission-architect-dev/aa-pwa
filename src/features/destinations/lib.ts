import "server-only";

import { DESTINATIONS } from "./data/destinations";
import { TAG_DEFINITIONS } from "./data/tags";
import type { Destination, DestinationFact, DestinationTag, FactKey, TagDefinition } from "./data/types";

/** A filter chip or "best for" page needs at least this many destinations, so no page is thin. */
export const MIN_DESTINATIONS_PER_TAG = 2;

export const HUB_PATH = "/study-in";

export type Faq = { question: string; answer: string };

/** Destinations with a live page. Unpublished ones are drafts: never shown, linked or listed. */
const PUBLISHED: readonly Destination[] = DESTINATIONS.filter((destination) => destination.published);

export function allDestinations(): readonly Destination[] {
  return PUBLISHED;
}

/** A published destination, or null. */
export function getDestination(slug: string): Destination | null {
  return PUBLISHED.find((destination) => destination.slug === slug) ?? null;
}

/** Every destination, published or not, for the Studio's "related destination" picker. */
export function destinationOptions(): { slug: string; name: string }[] {
  return DESTINATIONS.map((destination) => ({ slug: destination.slug, name: destination.published ? destination.shortName : `${destination.shortName}, not live yet` }));
}

/**
 * A6: ISO codes of the guides a destination page lists: the country's own code,
 * or for a regional overview such as Europe, the codes of its published countries.
 */
export function guideCountryCodes(destination: Destination): string[] {
  if (destination.finderCountry) return [destination.finderCountry];
  return childDestinations(destination.slug).flatMap((child) => (child.finderCountry ? [child.finderCountry] : []));
}

export function destinationHref(slug: string): string {
  return `${HUB_PATH}/${slug}`;
}

export function bestForHref(tag: DestinationTag): string {
  return `${HUB_PATH}/best-for/${tag}`;
}

export function destinationsWithTag(tag: DestinationTag, from: readonly Destination[] = PUBLISHED): Destination[] {
  return from.filter((destination) => destination.tags.includes(tag));
}

/** Tags carried by enough destinations to earn a filter chip and a "best for" page, in definition order. */
export function eligibleTags(from: readonly Destination[] = PUBLISHED, definitions: readonly TagDefinition[] = TAG_DEFINITIONS): TagDefinition[] {
  return definitions.filter((definition) => destinationsWithTag(definition.tag, from).length >= MIN_DESTINATIONS_PER_TAG);
}

export function getEligibleTag(tag: string): TagDefinition | null {
  return eligibleTags().find((definition) => definition.tag === tag) ?? null;
}

export function fact(destination: Destination, key: FactKey): DestinationFact | undefined {
  return destination.facts.find((item) => item.key === key);
}

/** Country pages that sit under a regional overview, e.g. Germany under Europe. */
export function childDestinations(parentSlug: string): Destination[] {
  return PUBLISHED.filter((destination) => destination.partOf === parentSlug);
}

/** The published regional overview a country page belongs to, e.g. Europe for France. */
export function parentDestination(destination: Destination): Destination | null {
  return destination.partOf ? getDestination(destination.partOf) : null;
}

/** Breadcrumb trail for a destination page: Home, Destinations, its region if any, the page. */
export function destinationTrail(destination: Destination): { name: string; path: string }[] {
  const parent = parentDestination(destination);
  return [
    { name: "Home", path: "/" },
    { name: "Destinations", path: HUB_PATH },
    ...(parent ? [{ name: parent.title, path: destinationHref(parent.slug) }] : []),
    { name: destination.title, path: destinationHref(destination.slug) },
  ];
}

/** Pluralised count label, always given a count calculated from the data. */
export function countLabel(count: number): string {
  return `${count} ${count === 1 ? "destination" : "destinations"}`;
}

/** "the UK, Canada and Australia". */
export function listNames(destinations: readonly Destination[]): string {
  const names = destinations.map((destination) => destination.name);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "UK, USA and Canada": short names, for lines that already say "the". */
export function listShortNames(destinations: readonly Destination[] = allDestinations()): string {
  const names = destinations.map((destination) => destination.shortName);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** One line on what we do, built from the destination data (llms.txt, share image). */
export function serviceSummary(): string {
  // Countries inside a regional overview, e.g. France in Europe, are covered by the region's name.
  return `Study-abroad guidance, tools and mentors for students applying to the ${listShortNames(PUBLISHED.filter((destination) => !destination.partOf))}`;
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const sentence = (text: string) => text.replace(/\.?$/, ".");

/** Hub FAQ. Answers that name countries are built from the data, so they never go stale. */
export function hubFaq(from: readonly Destination[] = PUBLISHED): Faq[] {
  const faq: Faq[] = [];
  const withWork = destinationsWithTag("post-study-work", from);
  if (withWork.length) {
    faq.push({
      question: "Which study destinations let me work after I graduate?",
      answer: withWork
        .flatMap((destination) => {
          const work = fact(destination, "postStudyWork");
          return work ? [`${capitalise(destination.name)}: ${work.value}. ${sentence(work.note)}`] : [];
        })
        .join(" "),
    });
  }
  const shorter = destinationsWithTag("short-degree", from);
  if (shorter.length) {
    faq.push({
      question: "Where can I finish my degree sooner?",
      answer: `${capitalise(listNames(shorter))} offer 3-year bachelor's degrees or 1-year master's degrees for many courses. Each destination page shows how long each degree usually takes.`,
    });
  }
  faq.push(
    {
      question: "Do I need IELTS to study abroad?",
      answer: "Most universities ask for an English test such as IELTS, and some visas do too. Each destination page explains what that country asks for, and you can practise with our free IELTS reading test.",
    },
    {
      question: "Which documents do Pakistani students need to attest?",
      answer: "HEC attests university degrees through its online Degree Attestation System. IBCC attests Matric and Intermediate certificates, and O and A levels once IBCC has made them equivalent.",
    },
    {
      question: "Can The Admission Architect help me choose a destination?",
      answer: "Yes. Book a free call and we'll help you compare destinations for your course, budget and plans after graduating.",
    },
  );
  return faq;
}

/** "Best for" page FAQ: one generated question per destination, then the tag's static questions. */
export function bestForFaq(definition: TagDefinition, destinations: readonly Destination[]): Faq[] {
  const generated = destinations.flatMap((destination): Faq[] => {
    switch (definition.tag) {
      case "post-study-work": {
        const work = fact(destination, "postStudyWork");
        return work ? [{ question: `How long can I work in ${destination.name} after graduating?`, answer: `${work.value}. ${sentence(work.note)}` }] : [];
      }
      case "short-degree": {
        const bachelor = fact(destination, "bachelorLength");
        const master = fact(destination, "masterLength");
        if (!bachelor || !master) return [];
        return [
          {
            question: `How long are degrees in ${destination.name}?`,
            answer: `Bachelor's degree: ${bachelor.value}. ${sentence(bachelor.note)} Master's degree: ${master.value}. ${sentence(master.note)}`,
          },
        ];
      }
      case "low-tuition": {
        const tuition = fact(destination, "tuition");
        return tuition ? [{ question: `How much is tuition in ${destination.name}?`, answer: `${tuition.value}. ${sentence(tuition.note)}` }] : [];
      }
      case "close-to-home":
        return [];
    }
  });
  return [...generated, ...definition.faq];
}
