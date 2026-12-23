import Image from "next/image";
import clsx from "clsx";

import { SectionHeader } from "@/components/ui/section-header";

const STEPS = [
  {
    title: "Find your fit",
    text: "Career test and university finder show Reach, Target and Safe options for your grades and budget.",
  },
  {
    title: "Prepare with confidence",
    text: "Practise IELTS, upload documents once, and get your personal statement reviewed by a mentor.",
  },
  {
    title: "Apply and track",
    text: "Every application, deadline and offer in one tracker, with your counsellor one message away.",
  },
] as const;

export function HomeHowItWorks() {
  return (
    <section aria-labelledby="home-how-title" className="mx-auto grid max-w-content items-center gap-14 px-4 py-16 sm:px-6 md:py-22 lg:grid-cols-2">
      <div className="relative order-last h-[340px] overflow-hidden rounded-[32px_32px_32px_999px] sm:h-[440px] lg:order-first lg:h-[520px]">
        <Image src="/images/aa-plan-together.jpg" alt="Two students planning together on a laptop" fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" style={{ objectPosition: "50% 40%" }} />
      </div>
      <div className="flex flex-col gap-7">
        <SectionHeader id="home-how-title" eyebrow="How it works" title="Three steps from “where do I start?” to your offer." />
        <ol className="flex flex-col gap-7">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-[18px]">
              <span
                aria-hidden="true"
                className={clsx(
                  "inline-flex size-11 shrink-0 items-center justify-center rounded-full font-extrabold",
                  index === STEPS.length - 1 ? "bg-accent text-brand" : "bg-brand text-on-brand",
                )}
              >
                {index + 1}
              </span>
              <div>
                <h3 className="text-xl font-bold text-brand">{step.title}</h3>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
