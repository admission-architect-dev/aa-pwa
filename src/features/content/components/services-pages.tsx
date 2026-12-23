import Link from "next/link";
import clsx from "clsx";

import { JsonLd } from "@/components/seo/json-ld";
import { buttonClassName } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { Breadcrumbs, SECTION } from "@/features/destinations/components/shared";
import { absoluteUrl, breadcrumbJsonLd, ORGANIZATION_ID, webPageJsonLd } from "@/lib/seo/json-ld";

import { consultationHref, SERVICES, SERVICES_PATH } from "../constants/services";

export const SERVICES_TITLE = "Study abroad services";
export const SERVICES_DESCRIPTION =
  "University shortlisting, personal statements, applications, visa guidance, school mentoring and virtual internships. Start with a free consultation.";

const SERVICES_CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Services", path: SERVICES_PATH },
] as const;

const H1 = "text-[2.25rem] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance text-brand md:text-[clamp(40px,4.6vw,56px)]";

/** WebPage, breadcrumbs and one Service per visible service. No prices or offers: the page shows none. */
export function servicesJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      webPageJsonLd({ name: SERVICES_TITLE, description: SERVICES_DESCRIPTION, path: SERVICES_PATH }),
      breadcrumbJsonLd(SERVICES_CRUMBS),
      ...SERVICES.map((service) => ({
        "@type": "Service",
        name: service.name,
        serviceType: service.name,
        description: service.text,
        url: absoluteUrl(`${SERVICES_PATH}#${service.id}`),
        provider: { "@type": "Organization", "@id": ORGANIZATION_ID, name: SITE_CONFIG.name },
      })),
    ],
  };
}

const visibleCrumbs = (crumbs: readonly { name: string; path: string }[]) =>
  crumbs.map((crumb, index) => (index === crumbs.length - 1 ? { name: crumb.name } : { name: crumb.name, href: crumb.path }));

/** A3: /study-abroad-services. Every service starts with a free consultation; there are no prices. */
export function ServicesPage() {
  return (
    <>
      <JsonLd data={servicesJsonLd()} />
      <section aria-labelledby="services-title" className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-16")}>
        <Breadcrumbs items={visibleCrumbs(SERVICES_CRUMBS)} />
        <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div className="flex flex-col gap-5">
            <h1 id="services-title" className={H1}>
              {SERVICES_TITLE}
            </h1>
            <p className="max-w-[580px] text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">
              Honest, independent help at every step, from choosing universities to applying for your visa. Every service starts with a free consultation, where we
              look at your plans and tell you plainly how we can help.
            </p>
            <Link href={consultationHref("services")} className={clsx(buttonClassName({ size: "lg" }), "self-start")}>
              Book a free consultation
            </Link>
          </div>
          <nav aria-labelledby="services-index-title" className="rounded-[22px] border border-line bg-canvas p-6">
            <h2 id="services-index-title" className="text-sm font-bold text-ink-muted">
              On this page
            </h2>
            <ul className="mt-3 flex flex-col">
              {SERVICES.map((service) => (
                <li key={service.id} className="border-t border-line first:border-t-0">
                  <a href={`#${service.id}`} className="flex min-h-11 items-center font-semibold text-brand no-underline hover:underline">
                    {service.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      <section aria-label="Our services" className="border-t border-line">
        <ul className={clsx(SECTION, "grid gap-x-12 gap-y-14 py-16 md:grid-cols-2 md:py-20")}>
          {SERVICES.map((service) => (
            <li key={service.id} id={service.id} className="flex scroll-mt-24 flex-col gap-4 border-t-[3px] border-accent pt-6">
              <h2 className="text-[1.5rem] leading-tight font-extrabold tracking-[-0.01em] text-brand">{service.name}</h2>
              <p className="leading-[1.7] text-ink-muted">{service.text}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
                <Link href={consultationHref(service.id)} className={buttonClassName({ variant: "secondary" })}>
                  Book a free consultation<span className="sr-only">: {service.name}</span>
                </Link>
                {service.more ? (
                  <Link href={service.more.href} className="font-semibold text-link underline-offset-2 hover:underline">
                    {service.more.label}
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="services-start-title" className={clsx(SECTION, "pb-6")}>
        <div className="flex flex-col items-start gap-5 rounded-[32px] bg-brand px-6 py-12 sm:px-12 sm:py-14 md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-[560px] flex-col gap-2">
            <h2 id="services-start-title" className="text-[1.75rem] leading-tight font-extrabold text-white">
              Not sure which service you need?
            </h2>
            <p className="text-on-brand-muted">Tell us where you want to study and what worries you most. We&apos;ll suggest where to start, even if that&apos;s one of our free tools.</p>
          </div>
          <Link href={consultationHref("services")} className={buttonClassName({ variant: "gold", size: "lg" })}>
            Book a free consultation
          </Link>
        </div>
      </section>
    </>
  );
}
