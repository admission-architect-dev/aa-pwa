import { ChevronDown } from "lucide-react";
import Link from "next/link";

import { ArchImage } from "@/components/ui/arch-image";
import { SectionHeader } from "@/components/ui/section-header";

const QUESTIONS = [
  {
    q: "Is the app free to use?",
    a: "Yes. Creating an account is free, and so are the university finder, Archie (our AI assistant), guides, cost calculator and document vault. Our paid services, Signature Admissions and The Architect Programme, add a dedicated team who handle your applications with you.",
  },
  {
    q: "How much do your services cost?",
    a: "It depends on your destination and how many applications you need. After your consultation we'll give you a clear price, with no obligation.",
  },
  { q: "Which countries do you cover?", a: "The UK, USA, Canada, Australia and Europe, with a Global option for other destinations." },
  { q: "I'm under 18. Can I join?", a: "Yes. A parent or guardian approves your account before you can pay, upload documents or join internships." },
  {
    q: "Who are the mentors?",
    a: "People with real experience of international admissions. We choose every mentor ourselves, and each one follows our safeguarding rules when working with under-18s.",
  },
  {
    q: "Do you help with visas?",
    a: "Yes. We guide you through the student visa for your destination: the documents you need, the funds to show and your timeline. The visa decision itself is always made by that country's immigration authority.",
  },
] as const;

export function HomeFaq() {
  return (
    <section aria-labelledby="home-faq-title" className="mx-auto grid max-w-content gap-12 px-4 py-16 sm:px-6 md:py-22 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <SectionHeader
          id="home-faq-title"
          eyebrow="Questions"
          title="Good to know."
          intro={
            <>
              Still unsure?{" "}
              <Link href="/assistant" className="font-semibold text-link underline underline-offset-2">
                Ask Archie
              </Link>
              , our AI guide, or{" "}
              <Link href="/contact" className="font-semibold text-link underline underline-offset-2">
                book a free call
              </Link>
              .
            </>
          }
        />
        <ArchImage
          src="/images/aa-passport.jpg"
          alt="A passport held up at an airport"
          sizes="380px"
          className="mt-2 hidden h-[260px] w-full max-w-[380px] lg:block [&>div]:rounded-[999px_999px_24px_24px]"
        />
      </div>
      <div className="flex flex-col">
        {QUESTIONS.map(({ q, a }) => (
          <details key={q} className="group border-b border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-5 text-[1.0625rem] font-bold text-brand [&::-webkit-details-marker]:hidden">
              {q}
              <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
            </summary>
            <p className="pb-5 text-[0.9375rem] leading-relaxed text-ink-muted">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
