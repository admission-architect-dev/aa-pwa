import Image from "next/image";

import { SectionHeader } from "@/components/ui/section-header";

const PHOTO_CARDS = [
  {
    src: "/images/aa-mentor.jpg",
    alt: "A mentor helping a student on a laptop",
    position: "50% 50%",
    title: "One-to-one sessions",
    text: "Statement reviews, shortlisting and interview prep, booked in your own time zone.",
  },
  {
    src: "/images/aa-mentor2.jpg",
    alt: "Two students talking on campus",
    position: "50% 30%",
    title: "Real admissions experience",
    text: "Mentors with real experience of international admissions, so the advice is practical and current.",
  },
] as const;

export function HomeMentors() {
  return (
    <section aria-labelledby="home-mentors-title" className="mx-auto flex max-w-content flex-col gap-10 px-4 py-16 sm:px-6 md:py-22">
      <SectionHeader id="home-mentors-title" eyebrow="Real people beside you" title="Mentors who know the path you're on." />
      <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {PHOTO_CARDS.map((card) => (
          <li key={card.title} className="relative isolate flex min-h-[380px] items-end overflow-hidden rounded-[28px] sm:min-h-[420px]">
            <Image src={card.src} alt={card.alt} fill sizes="(min-width: 1200px) 380px, (min-width: 768px) 50vw, 100vw" className="-z-10 object-cover" style={{ objectPosition: card.position }} />
            <div className="m-4 flex flex-col gap-1.5 rounded-[18px] bg-surface p-[18px]">
              <h3 className="text-[1.0625rem] font-extrabold text-brand">{card.title}</h3>
              <p className="text-sm leading-normal text-ink-muted">{card.text}</p>
            </div>
          </li>
        ))}
        <li className="flex min-h-[320px] flex-col justify-between gap-6 rounded-[28px] bg-brand p-8 md:col-span-2 lg:col-span-1 lg:min-h-[420px]">
          <svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" className="fill-accent">
            <path d="M7 7h4v4c0 3-2 5-4 6l-1-1.5c1.3-.8 2-2 2-3.5H7zM14 7h4v4c0 3-2 5-4 6l-1-1.5c1.3-.8 2-2 2-3.5h-1z" />
          </svg>
          <figure className="flex flex-col gap-6">
            <blockquote className="text-[1.375rem] leading-[1.45] font-bold text-white">
              <p>Every student deserves to know exactly where they stand and what to do next. That&apos;s the promise behind everything we build.</p>
            </blockquote>
            <figcaption className="flex items-center gap-3">
              <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-white ring-2 ring-[#CFA96E]">
                <Image src="/images/brand/logo-emblem.png" alt="" width={40} height={40} sizes="40px" className="size-10 object-contain" />
              </span>
              <span>
                <span className="block font-bold text-white">The Admission Architect team</span>
                <span className="mt-0.5 block text-[0.8125rem] text-on-brand-muted">Building futures, together.</span>
              </span>
            </figcaption>
          </figure>
        </li>
      </ul>
    </section>
  );
}
