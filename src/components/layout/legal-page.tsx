import type { ReactNode } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LEGAL_LAST_UPDATED } from "@/config/legal";

/** Long-form legal text: one readable column, a contents list and anchored sections. */
export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: ReactNode;
  sections: readonly { id: string; heading: string; body: ReactNode }[];
}) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title={title} description={`Last updated ${LEGAL_LAST_UPDATED}`} />
      <div className="mt-8 max-w-prose space-y-4 leading-7">{intro}</div>
      <nav aria-label="On this page" className="mt-8 max-w-prose">
        <h2 className="font-semibold">On this page</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.heading}</a>
            </li>
          ))}
        </ol>
      </nav>
      {sections.map((section) => (
        <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="mt-10 max-w-prose scroll-mt-20">
          <h2 id={`${section.id}-title`} className="text-xl font-bold tracking-tight">
            {section.heading}
          </h2>
          <div className="mt-3 space-y-3 leading-7 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">{section.body}</div>
        </section>
      ))}
    </div>
  );
}
