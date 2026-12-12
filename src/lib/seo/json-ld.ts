import { CONTACT } from "@/config/contact";
import { SITE_CONFIG } from "@/config/site";

/**
 * Shared JSON-LD builders. Everything here describes what the page visibly shows: no ratings,
 * founding dates or other claims we haven't confirmed (owner, 13 Dec 2026).
 */

/** Absolute URL on this deployment, for canonical-matching JSON-LD. APP_URL is a public value, not a secret. */
export function absoluteUrl(path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${path === "/" ? "" : path}`;
}

/** JSON for a <script type="application/ld+json">, with "<" escaped as the Next.js JSON-LD guide advises. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export const ORGANIZATION_ID = `${SITE_CONFIG.url}/#organization`;

/** Site-wide EducationalOrganization, exactly the fields the owner approved. */
export const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "EducationalOrganization",
  "@id": ORGANIZATION_ID,
  name: SITE_CONFIG.name,
  url: SITE_CONFIG.url,
  logo: `${SITE_CONFIG.url}/icons/icon-512.png`,
  email: CONTACT.email,
  telephone: CONTACT.phone,
  areaServed: [
    { "@type": "City", name: "Lahore" },
    { "@type": "Country", name: "Pakistan" },
  ],
  sameAs: [
    "https://www.instagram.com/theadmissionarchitect/",
    "https://www.linkedin.com/company/the-admission-architect/",
    "https://www.facebook.com/TheAdmissionArchitect/",
    "https://www.tiktok.com/@theadmissionarchitect",
  ],
} as const;

export type FaqItem = { readonly question: string; readonly answer: string };

export function faqPageJsonLd(faq: readonly FaqItem[]) {
  return {
    "@type": "FAQPage",
    mainEntity: faq.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
  };
}

export type Crumb = { readonly name: string; readonly path: string };

export function breadcrumbJsonLd(items: readonly Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absoluteUrl(item.path) })),
  };
}

export type WebPageInput = { name: string; description: string; path: string; dateModified?: string };

export function webPageJsonLd({ name, description, path, dateModified }: WebPageInput) {
  return {
    "@type": "WebPage",
    name,
    description,
    url: absoluteUrl(path),
    inLanguage: "en",
    ...(dateModified ? { dateModified } : {}),
    publisher: { "@type": "Organization", "@id": ORGANIZATION_ID, name: SITE_CONFIG.name },
  };
}

/** WebPage plus BreadcrumbList for an ordinary page. The last crumb is the page itself. */
export function webPageWithBreadcrumbs(page: WebPageInput, crumbs: readonly Crumb[]) {
  return { "@context": "https://schema.org", "@graph": [webPageJsonLd(page), breadcrumbJsonLd(crumbs)] };
}
