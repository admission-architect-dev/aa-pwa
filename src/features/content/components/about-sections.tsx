import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";

import { ArchImage } from "@/components/ui/arch-image";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { TAGLINE } from "@/config/contact";
import { getJoinLink } from "@/features/auth/server/join-link";
import { DATA_CREDITS } from "@/features/university-finder/constants/university.constants";

import { FOUNDER } from "../constants/founder";
import { joinLabel } from "./home-hero";

/**
 * About us (docs/design/screens/Public-About.dc.html). Copy as approved on 2026-12-03:
 * mentors are described by admissions experience, and "Next" doesn't announce live sessions.
 * Don't add names, numbers or claims that aren't in the mockup. The founder section's words
 * come only from constants/founder.ts (approved by the owner, Dec 2026).
 */

const WHAT_WE_DO = [
  { title: "Guidance, made personal", text: "A university finder that explains every match, and counsellors who build an application strategy around each student." },
  { title: "AI that knows its limits", text: "An assistant that answers from our own published guides, labels general answers clearly, and hands over to a person when it matters." },
  { title: "Test preparation", text: "IELTS Speaking practice and an AI tutor, with instant, estimated feedback." },
  { title: "Virtual internships", text: "Four-week supervised projects for students aged 13 to 18, with a mentor and a certificate." },
] as const;

const VALUES = [
  { title: "Student first", text: "We recommend what's right for the student, not what's easiest to sell.", border: "border-brand" },
  { title: "Honest by design", text: "Clear prices, clear odds, and clear labels on anything an AI wrote.", border: "border-accent" },
  { title: "Safe for everyone", text: "Parent consent for under-18s, private documents, and safeguarding built into every feature.", border: "border-link" },
  { title: "Access for all", text: "Free tools for every student, and expert help that doesn't cost a fortune.", border: "border-brand" },
] as const;

const TEAM = ["Admissions counsellors", "Mentors", "Engineers"] as const;

const ROADMAP = [
  { when: "Today", text: "A complete platform for students applying to the UK, USA, Canada, Australia and Europe." },
  { when: "Next", text: "More destinations, languages and tests." },
  { when: "The goal", text: "To be the trusted first step for any student, anywhere, who dreams of studying abroad." },
] as const;

const SECTION = "mx-auto max-w-content px-4 sm:px-6";

function AboutHero() {
  return (
    <section aria-labelledby="about-title" className={clsx(SECTION, "grid items-center gap-14 pt-14 pb-16 md:pt-22 md:pb-18 lg:grid-cols-2")}>
      <div className="flex flex-col gap-6">
        <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-gold-ink uppercase">About us</p>
        <h1 id="about-title" className="text-[2.5rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-brand md:text-[clamp(40px,5vw,62px)]">
          We&apos;re building the path to studying abroad that we wish we&apos;d had.
        </h1>
        <p className="max-w-[540px] text-[1.0625rem] leading-[1.65] text-ink-muted sm:text-[1.1875rem]">
          We are an education technology company that brings expert admissions guidance, test preparation, mentoring and
          real-world experience into one platform, so every ambitious student can plan their future with confidence,
          wherever they start from.
        </p>
      </div>
      <div className="flex justify-center pt-4 pl-6">
        <ArchImage
          src="/images/aa-gradGroup.jpg"
          alt="Three graduates celebrating outdoors"
          sizes="(min-width: 1024px) 440px, 76vw"
          objectPosition="50% 30%"
          preload
          outline
          className="aspect-[19/24] w-[76%] max-w-[440px]"
        />
      </div>
    </section>
  );
}

function AboutVisionMission() {
  return (
    <section aria-label="Our vision and mission" className="bg-brand">
      <div className={clsx(SECTION, "grid gap-10 py-16 md:grid-cols-2 md:py-20")}>
        <div className="flex flex-col gap-3.5">
          <h2 className="text-[0.8125rem] font-extrabold tracking-[0.14em] text-accent uppercase">Our vision</h2>
          <p className="text-2xl leading-[1.3] font-extrabold text-white sm:text-[1.75rem]">A world where no student&apos;s potential is lost to admissions guesswork.</p>
        </div>
        <div className="flex flex-col gap-3.5">
          <h2 className="text-[0.8125rem] font-extrabold tracking-[0.14em] text-accent uppercase">Our mission</h2>
          <p className="text-[1.0625rem] leading-[1.65] text-[#DCE6F0] sm:text-lg">
            To give students the clarity, intelligent tools, and dedicated mentorship they need early on to become the
            standout candidates top universities look for without gatekeeping or prohibitive costs.
          </p>
        </div>
      </div>
    </section>
  );
}

function AboutWhyWeExist() {
  return (
    <section aria-labelledby="about-why-title" className={clsx(SECTION, "grid items-center gap-14 py-16 md:py-24 lg:grid-cols-2")}>
      <div className="relative h-[320px] overflow-hidden rounded-[32px_32px_999px_32px] sm:h-[420px] lg:h-[480px]">
        <Image src="/images/aa-study-laptop.jpg" alt="Two students working together at a laptop" fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" style={{ objectPosition: "50% 40%" }} />
      </div>
      <div className="flex flex-col gap-[18px]">
        <SectionHeader id="about-why-title" eyebrow="Why we exist" title="Too many capable students are held back by guesswork." />
        <p className="text-[1.0625rem] leading-[1.7] text-ink-muted">
          Choosing a country, a course and a university is one of the biggest decisions a young person makes. Yet the advice is
          often scattered, expensive or shaped by who pays the adviser. Families rely on hearsay, deadlines slip, and strong
          students settle for less than they could achieve.
        </p>
        <p className="text-[1.0625rem] leading-[1.7] text-ink-muted">
          We started because we saw this from the inside, after years of guiding students into universities around the world.
          We knew the knowledge existed. It just wasn&apos;t reaching the students who needed it most.
        </p>
      </div>
    </section>
  );
}

/** A2: the founder's profile, highlights and message. Author links on guides point to #founder. */
export function AboutFounder() {
  const { message } = FOUNDER;
  return (
    <section id="founder" aria-labelledby="about-founder-title" className="scroll-mt-24 border-t border-line">
      <div className={clsx(SECTION, "grid gap-12 py-16 md:py-22 lg:grid-cols-[5fr_7fr] lg:gap-16")}>
        <div className="flex flex-col gap-6">
          <h2 id="about-founder-title" className="text-[clamp(28px,3.4vw,40px)] leading-[1.1] font-extrabold tracking-[-0.02em] text-brand">
            {FOUNDER.nameAndTitle}
          </h2>
          <p className="text-[1.0625rem] leading-[1.7] text-ink-muted">{FOUNDER.profile}</p>
          <ul aria-label={`${FOUNDER.name} in brief`} className="grid grid-cols-2 gap-x-6 gap-y-5">
            {FOUNDER.highlights.map((highlight) => (
              <li key={highlight} className="border-l-[3px] border-accent pl-3.5 text-[0.9375rem] leading-snug font-bold text-brand">
                {highlight}
              </li>
            ))}
          </ul>
        </div>
        <figure className="flex flex-col gap-5 rounded-[28px] border border-line border-t-[6px] border-t-accent bg-canvas p-7 sm:p-10">
          <h3 className="text-[1.375rem] font-extrabold text-brand">{message.heading}</h3>
          <blockquote className="flex flex-col gap-4 text-[1.0625rem] leading-[1.75] text-neutral">
            {message.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </blockquote>
          <figcaption className="flex flex-col gap-1 border-t border-line pt-5">
            <span className="text-lg font-extrabold text-brand">{message.signOff}</span>
            <span className="text-[0.9375rem] text-ink-muted">{message.signature}</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

function AboutWhatWeDo() {
  return (
    <section aria-labelledby="about-what-title" className="border-y border-line bg-canvas">
      <div className={clsx(SECTION, "flex flex-col gap-10 py-16 md:py-22")}>
        <SectionHeader id="about-what-title" eyebrow="What we do" title="One platform for the whole journey." />
        <ul className="grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
          {WHAT_WE_DO.map((item) => (
            <Card key={item.title} as="li" className="flex flex-col gap-2.5 rounded-[22px] p-[26px]">
              <h3 className="text-[1.1875rem] font-extrabold text-brand">{item.title}</h3>
              <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{item.text}</p>
            </Card>
          ))}
        </ul>
      </div>
    </section>
  );
}

function AboutValues() {
  return (
    <section aria-labelledby="about-values-title" className={clsx(SECTION, "flex flex-col gap-10 py-16 md:py-24")}>
      <SectionHeader id="about-values-title" eyebrow="What we stand for" title="Our values" />
      <ul className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
        {VALUES.map((value) => (
          <li key={value.title} className={clsx("flex flex-col gap-2.5 border-t-[3px] pt-[18px]", value.border)}>
            <h3 className="text-[1.1875rem] font-extrabold text-brand">{value.title}</h3>
            <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{value.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AboutWhoWeAre() {
  return (
    <section aria-labelledby="about-who-title" className="border-t border-line bg-canvas">
      <div className={clsx(SECTION, "grid items-center gap-14 py-16 md:py-22 lg:grid-cols-2")}>
        <div className="flex flex-col gap-[18px]">
          <SectionHeader id="about-who-title" eyebrow="Who we are" title="Admissions experts and technologists, working as one team." />
          <p className="text-[1.0625rem] leading-[1.7] text-ink-muted">
            We combine years of hands-on experience in international student recruitment across the UK, Europe, North America,
            Australia, Asia and the Middle East with a product team that builds modern, secure software. Our mentors have real
            experience of international admissions. Students can also join supervised online projects that they can write
            about in their applications.
          </p>
          <ul className="flex flex-wrap gap-2.5" aria-label="Our team">
            {TEAM.map((role) => (
              <li key={role} className="rounded-full border border-line bg-surface px-3.5 py-2 text-sm font-bold text-brand">
                {role}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative h-[320px] overflow-hidden rounded-[32px_999px_32px_32px] sm:h-[400px] lg:h-[440px]">
          {/* A stock photo until we have a real one: the alt text must never say he's one of our team. */}
          <Image src="/images/aa-team.jpg" alt="A smiling man in an office with people talking behind him" fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" style={{ objectPosition: "40% 40%" }} />
        </div>
      </div>
    </section>
  );
}

function AboutRoadmap() {
  return (
    <section aria-labelledby="about-next-title" className={clsx(SECTION, "flex flex-col gap-10 py-16 md:py-24")}>
      <SectionHeader id="about-next-title" eyebrow="Where we're going" title="Built to grow with every student we help." />
      <ol className="grid gap-[18px] md:grid-cols-3">
        {ROADMAP.map((step) => (
          <li key={step.when} className="flex flex-col gap-2.5 rounded-[22px] border border-line p-[26px]">
            <span className="text-[0.8125rem] font-extrabold tracking-[0.04em] text-gold-ink uppercase">{step.when}</span>
            <p className="leading-relaxed text-neutral">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function AboutCallToAction() {
  const join = getJoinLink();
  return (
    <section aria-labelledby="about-cta-title" className={clsx(SECTION, "pb-6")}>
      <div className="flex flex-col items-center gap-[18px] rounded-[32px] bg-brand px-6 py-14 text-center sm:px-10 sm:py-16">
        <h2 id="about-cta-title" className="text-[clamp(30px,4vw,44px)] leading-[1.1] font-extrabold text-white">
          {TAGLINE}
        </h2>
        <p className="max-w-[560px] text-[1.0625rem] leading-relaxed text-on-brand-muted">
          Start now, or talk to us about partnering, mentoring or joining the team.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href={join.href} className={buttonClassName({ variant: "gold", size: "lg" })}>
            {joinLabel(join)}
          </Link>
          <Link href="/contact" className={buttonClassName({ variant: "outline-inverse", size: "lg" })}>
            Know more
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Licence credits for data we reuse (HESA Discover Uni and CRICOS; both licences require them). */
export function AboutDataSources() {
  return (
    <section id="data-sources" aria-labelledby="about-data-title" className={clsx(SECTION, "scroll-mt-24 pt-10 pb-6")}>
      <h2 id="about-data-title" className="text-lg font-bold text-brand">
        Data sources
      </h2>
      {DATA_CREDITS.map(({ credit, licence, licenceUrl }) => (
        <p key={licenceUrl} className="mt-2 max-w-[720px] text-sm leading-relaxed text-neutral">
          {credit}{" "}
          <a href={licenceUrl} target="_blank" rel="noopener noreferrer" className="text-link underline">
            Read the {licence} licence
          </a>
          .
        </p>
      ))}
    </section>
  );
}

export function AboutPage() {
  return (
    <>
      <AboutHero />
      <AboutVisionMission />
      <AboutWhyWeExist />
      <AboutFounder />
      <AboutWhatWeDo />
      <AboutValues />
      <AboutWhoWeAre />
      <AboutRoadmap />
      <AboutCallToAction />
      <AboutDataSources />
    </>
  );
}
