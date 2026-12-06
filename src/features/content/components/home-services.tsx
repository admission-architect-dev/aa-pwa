import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";

/** Paid packages. [PRICE] stays a visible placeholder until the business sets prices. */
export function HomeServices() {
  return (
    <section aria-labelledby="home-services-title" className="border-t border-line bg-canvas">
      <div className="mx-auto flex max-w-content flex-col gap-10 px-4 py-16 sm:px-6 md:py-22">
        <SectionHeader id="home-services-title" eyebrow="Services" title="Expert help, when you want a person beside you." />
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-6">
          <Card as="li" className="flex flex-col gap-[18px] rounded-[24px] p-6 sm:p-8">
            <h3 className="text-2xl font-extrabold text-brand">Signature Admissions</h3>
            <p className="text-[0.9375rem] leading-relaxed text-ink-muted">
              Full application support for your chosen destination: UK, USA, Canada &amp; Australia, Europe or Global.
            </p>
            <p className="text-[0.9375rem]">
              <span className="text-[1.75rem] font-extrabold text-brand">[PRICE]</span> from, by number of applications
            </p>
            <Link href="/contact" className={`${buttonClassName()} mt-auto self-start`}>
              Ask what&apos;s included
            </Link>
          </Card>
          <Card as="li" tone="navy" className="flex flex-col gap-[18px] rounded-[24px] p-6 sm:p-8">
            <span className="self-start rounded-full bg-accent px-3 py-1 text-xs font-extrabold tracking-[0.08em] text-brand uppercase">Long-term</span>
            <h3 className="text-2xl font-extrabold">The Architect Programme</h3>
            <p className="text-[0.9375rem] leading-relaxed text-on-brand-muted">
              A 1-year or 2-year journey: profile building, test prep, internships and applications, guided by one mentor.
            </p>
            <p className="text-[0.9375rem] text-on-brand-muted">
              <span className="text-[1.75rem] font-extrabold text-white">[PRICE]</span> per programme
            </p>
            <Link href="/contact" className={`${buttonClassName({ variant: "inverse" })} mt-auto self-start`}>
              Talk to us
            </Link>
          </Card>
        </ul>
      </div>
    </section>
  );
}
