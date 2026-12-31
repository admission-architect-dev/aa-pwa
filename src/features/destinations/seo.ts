import "server-only";

import { authorFor, DEFAULT_AUTHOR_ID } from "@/features/content/constants/article-links";
import { absoluteUrl, breadcrumbJsonLd, faqPageJsonLd, webPageJsonLd } from "@/lib/seo/json-ld";

import type { Destination } from "./data/types";
import { destinationHref, destinationTrail, type Faq } from "./lib";

export { absoluteUrl, breadcrumbJsonLd, faqPageJsonLd, serializeJsonLd } from "@/lib/seo/json-ld";

export function itemListJsonLd(name: string, destinations: readonly Destination[]) {
  return {
    "@type": "ItemList",
    name,
    numberOfItems: destinations.length,
    itemListElement: destinations.map((destination, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: destination.title,
      url: absoluteUrl(destinationHref(destination.slug)),
    })),
  };
}

/** Hub and "best for" pages: the destination list plus the visible FAQ. */
export function listPageJsonLd(name: string, destinations: readonly Destination[], faq: readonly Faq[]) {
  return { "@context": "https://schema.org", "@graph": [itemListJsonLd(name, destinations), faqPageJsonLd(faq)] };
}

/** Destination page: WebPage, BreadcrumbList and FAQPage, with dateModified from the data. */
export function destinationJsonLd(destination: Destination) {
  const path = destinationHref(destination.slug);
  const { name, jobTitle, profile, profilePath } = authorFor(DEFAULT_AUTHOR_ID);
  return {
    "@context": "https://schema.org",
    "@graph": [
      webPageJsonLd({
        name: destination.title,
        description: destination.seo.description,
        path,
        dateModified: destination.dateModified,
        author: { name, jobTitle, description: profile, profilePath },
      }),
      breadcrumbJsonLd(destinationTrail(destination)),
      faqPageJsonLd(destination.faq),
    ],
  };
}
