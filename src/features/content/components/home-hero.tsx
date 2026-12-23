import Image from "next/image";
import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { TAGLINE } from "@/config/contact";
import { getJoinLink } from "@/features/auth/server/join-link";

import { BackgroundVideo } from "./background-video";

/** Join button copy: "Start now" while sign-up is open, the waitlist label otherwise. */
export function joinLabel(join: { label: string; signUpOpen: boolean }): string {
  return join.signUpOpen ? "Start now" : join.label;
}

export function HomeHero() {
  const join = getJoinLink();
  return (
    <section aria-labelledby="home-hero-title" className="relative isolate flex min-h-[600px] items-end overflow-hidden bg-brand-strong md:min-h-[680px]">
      <BackgroundVideo src="/videos/aa-hero-reel.mp4" poster="/images/aa-hero-poster.jpg" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(8,28,48,0.88)_0%,rgba(8,28,48,0.62)_55%,rgba(8,28,48,0.5)_100%)]" />

      <div className="relative mx-auto flex w-full max-w-content flex-wrap items-end justify-between gap-10 px-4 pt-24 pb-24 sm:px-6 md:pt-30 md:pb-18 lg:pb-26">
        <div className="flex max-w-[760px] flex-col gap-6 md:gap-[26px]">
          <p className="inline-flex self-start rounded-full bg-accent px-3.5 py-1.5 text-[0.8125rem] font-bold text-brand">{TAGLINE}</p>
          <h1 id="home-hero-title" className="text-[2.375rem] leading-none font-extrabold tracking-[-0.03em] text-balance text-white sm:text-[2.75rem] md:text-[clamp(44px,6vw,80px)]">
            {/* Keep "study-abroad" on one line: never break at its hyphen (review 2026-12-03). */}
            Your <span className="whitespace-nowrap">study-abroad</span> plan, built with experts.
          </h1>
          <p className="max-w-[560px] text-[1.0625rem] leading-relaxed text-[#E2EAF2] sm:text-[1.1875rem]">
            Shortlist the right universities, prepare for your tests, build your documents and get matched with mentors
            who know international admissions, all in one place.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={join.href} className={buttonClassName({ variant: "inverse", size: "lg" })}>
              {joinLabel(join)}
            </Link>
            <Link href="/contact" className={buttonClassName({ variant: "outline-inverse", size: "lg" })}>
              Book a free call
            </Link>
          </div>
        </div>

        {/* Illustration of the app, not real data. */}
        <div aria-hidden="true" className="hidden w-[280px] flex-col gap-3 lg:flex">
          <div className="flex flex-col gap-2 rounded-[18px] bg-white/95 px-[18px] py-4 shadow-[0_16px_40px_rgba(0,0,0,0.25)]">
            <p className="text-xs font-bold tracking-[0.08em] text-ink-muted uppercase">Your next step</p>
            <p className="text-[0.9375rem] font-bold text-brand">Upload your passport</p>
            <div className="h-1.5 rounded-full bg-line">
              <div className="h-1.5 w-2/5 rounded-full bg-link" />
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-[18px] bg-brand px-4 py-3.5 text-white shadow-[0_16px_40px_rgba(0,0,0,0.25)]">
            <Image src="/images/aa-mentor-call.jpg" alt="" width={40} height={40} sizes="40px" className="size-10 shrink-0 rounded-full object-cover" style={{ objectPosition: "50% 20%" }} />
            <div>
              <p className="text-xs font-bold text-accent">Mentor call</p>
              <p className="mt-0.5 text-sm font-bold">Thu, 4:00 pm · Statement review</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
