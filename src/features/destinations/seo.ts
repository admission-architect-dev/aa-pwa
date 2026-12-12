import "server-only";

import { absoluteUrl, breadcrumbJsonLd, faqPageJsonLd, webPageJsonLd } from "@/lib/seo/json-ld";

import type { Destination } from "./data/types";
import { destinationHref, type Faq, HUB_PATH } from "./lib";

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
  return {
    "@context": "https://schema.org",
    "@graph": [
      webPageJsonLd({ name: destination.title, description: destination.seo.description, path, dateModified: destination.dateModified }),
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Destinations", path: HUB_PATH },
        { name: destination.title, path },
      ]),
      faqPageJsonLd(destination.faq),
    ],
  };
}
