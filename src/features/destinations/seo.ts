import "server-only";

import type { Destination } from "./data/types";
import { destinationHref, type Faq, HUB_PATH } from "./lib";

/** Absolute URL for JSON-LD and the sitemap. APP_URL is a public value, not a secret. */
export function absoluteUrl(path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${path === "/" ? "" : path}`;
}

/** JSON for a <script type="application/ld+json">, with "<" escaped as the Next.js JSON-LD guide advises. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function faqPageJsonLd(faq: readonly Faq[]) {
  return {
    "@type": "FAQPage",
    mainEntity: faq.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
  };
}

export function breadcrumbJsonLd(items: readonly { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absoluteUrl(item.path) })),
  };
}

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
      {
        "@type": "WebPage",
        name: destination.title,
        description: destination.seo.description,
        url: absoluteUrl(path),
        inLanguage: "en",
        dateModified: destination.dateModified,
        publisher: { "@type": "Organization", name: "The Admission Architect" },
      },
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Destinations", path: HUB_PATH },
        { name: destination.title, path },
      ]),
      faqPageJsonLd(destination.faq),
    ],
  };
}
