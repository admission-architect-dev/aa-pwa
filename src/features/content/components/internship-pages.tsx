import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import clsx from "clsx";

import { JsonLd } from "@/components/seo/json-ld";
import { ArchImage } from "@/components/ui/arch-image";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CONTACT } from "@/config/contact";
import { Breadcrumbs, H2, SECTION } from "@/features/destinations/components/shared";
import { breadcrumbJsonLd, faqPageJsonLd, webPageJsonLd } from "@/lib/seo/json-ld";

import { consultationHref, internshipHref, SERVICES_PATH, VIRTUAL_INTERNSHIPS_PATH } from "../constants/services";
import {
  getInternshipCourse,
  INTERNSHIP_ASSESSMENT,
  INTERNSHIP_AT_A_GLANCE,
  INTERNSHIP_COURSES,
  INTERNSHIP_PRICE,
  INTERNSHIP_PROGRAMME_FACTS,
  INTERNSHIP_SAFEGUARDING,
  INTERNSHIP_STAGES,
  INTERNSHIP_VALUE,
  type InternshipCourse,
  internshipMessage,
  VIRTUAL_INTERNSHIP_FAQ,
} from "../constants/virtual-internships";
import { EnrolDialog, ScrollLink } from "./internship-actions";

export const INTERNSHIPS_TITLE = "Virtual internships for students aged 13 to 18";
export const INTERNSHIPS_DESCRIPTION =
  "Four-week virtual internships for students aged 13 to 18, run online by our mentors. Complete a supervised project and receive a certificate and a portfolio.";

const MAIN_CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Services", path: SERVICES_PATH },
  { name: "Virtual internships", path: VIRTUAL_INTERNSHIPS_PATH },
] as const;
const courseCrumbs = (course: InternshipCourse) => [
  { name: "Virtual internships", path: VIRTUAL_INTERNSHIPS_PATH },
  { name: course.name, path: internshipHref(course.slug) },
];
const visibleCrumbs = (crumbs: readonly { name: string; path: string }[]) =>
  crumbs.map((crumb, index) => (index === crumbs.length - 1 ? { name: crumb.name } : { name: crumb.name, href: crumb.path }));

const H1 = "text-[2rem] leading-[1.1] font-extrabold tracking-[-0.02em] text-balance md:text-[clamp(40px,4.6vw,52px)]";
const LEAD = "max-w-[58ch] text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg";
const BAND = "border-y border-line bg-canvas";
const BLOCK = "py-12 md:py-20";

/** WebPage, breadcrumbs and the visible FAQ. No Offer and no price. */
function jsonLd(page: { name: string; description: string; path: string }, crumbs: readonly { name: string; path: string }[]) {
  return { "@context": "https://schema.org", "@graph": [webPageJsonLd(page), breadcrumbJsonLd(crumbs), faqPageJsonLd(VIRTUAL_INTERNSHIP_FAQ)] };
}

/** The dialog's links. The price is never part of the message or the addresses. */
function enrolLinks(course?: InternshipCourse) {
  const message = internshipMessage(course);
  const contact = consultationHref("virtual-internships");
  return {
    message,
    whatsappHref: `${CONTACT.whatsappHref}?text=${encodeURIComponent(message)}`,
    contactHref: course ? `${contact}&utm_campaign=${encodeURIComponent(course.slug)}` : contact,
  };
}

function SectionHead({ id, title, lead }: { id: string; title: string; lead?: string }) {
  return (
    <div className="mb-9 flex max-w-[700px] flex-col gap-3">
      <h2 id={id} className={H2}>
        {title}
      </h2>
      {lead ? <p className={LEAD}>{lead}</p> : null}
    </div>
  );
}

function CheckList({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={item} className="flex gap-3 py-2 leading-relaxed">
          <Check aria-hidden="true" strokeWidth={3} className="mt-1 size-[18px] shrink-0 text-gold-ink" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** How the assessment is split. The bars repeat the numbers beside them, so they're hidden from screen readers. */
function AssessmentSplit() {
  return (
    <ul className="flex flex-col gap-3.5">
      {INTERNSHIP_ASSESSMENT.map((part, index) => (
        <li key={part.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 font-semibold sm:grid-cols-[170px_1fr_48px]">
          <span>{part.label}</span>
          <span aria-hidden="true" className="order-last col-span-2 h-3.5 overflow-hidden rounded-full bg-brand-soft sm:order-none sm:col-span-1">
            <span className={clsx("block h-full rounded-full", index === 0 ? "bg-accent" : "bg-brand")} style={{ width: `${part.percent}%` }} />
          </span>
          <span>{part.percent}%</span>
        </li>
      ))}
    </ul>
  );
}

function InternshipFaq() {
  return (
    <div className="border-t border-line">
      {VIRTUAL_INTERNSHIP_FAQ.map(({ question, answer }) => (
        <details key={question} className="group border-b border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-[18px] text-[1.0625rem] font-bold text-brand [&::-webkit-details-marker]:hidden">
            <span data-faq-question>{question}</span>
            <ChevronDown aria-hidden="true" className="mr-1 size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <p className="max-w-[70ch] pr-10 pb-5 leading-relaxed text-ink-muted" data-faq-answer>
            {answer}
          </p>
        </details>
      ))}
    </div>
  );
}

function NavyPanel({ id, titleId, title, text, children }: { id?: string; titleId: string; title: string; text: string; children: ReactNode }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} aria-labelledby={titleId} className={clsx(SECTION, "scroll-mt-6 outline-none")}>
      <div className="flex flex-col items-start gap-6 rounded-[32px] bg-brand px-6 py-10 sm:px-12 sm:py-14 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-[54ch] flex-col gap-2">
          <h2 id={titleId} className="text-[1.5625rem] leading-tight font-extrabold tracking-[-0.02em] text-balance text-on-brand sm:text-[2.125rem]">
            {title}
          </h2>
          <p className="leading-relaxed text-on-brand-muted">{text}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

/** /virtual-internships-for-students. It shows no price. */
export function VirtualInternshipsPage() {
  return (
    <>
      <JsonLd data={jsonLd({ name: INTERNSHIPS_TITLE, description: INTERNSHIPS_DESCRIPTION, path: VIRTUAL_INTERNSHIPS_PATH }, MAIN_CRUMBS)} />
      <section aria-labelledby="internships-title" className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-14")}>
        <Breadcrumbs items={visibleCrumbs(MAIN_CRUMBS)} />
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
          <div className="flex flex-col items-start gap-[22px]">
            <h1 id="internships-title" className={clsx(H1, "text-brand")}>
              {INTERNSHIPS_TITLE}
            </h1>
            <p className={LEAD}>
              An early internship helps students find out what they enjoy, build skills beyond the classroom, and gain real work to show universities. In four weeks,
              they complete a supervised project in a field they choose.
            </p>
            <div className="flex flex-wrap gap-3">
              <ScrollLink target="courses">Explore areas of interest</ScrollLink>
              <ScrollLink target="value" variant="secondary">
                The value of an internship
              </ScrollLink>
            </div>
          </div>
          <div className="relative mx-auto aspect-[0.86] w-full max-w-[330px] lg:mr-0 lg:max-w-[430px]">
            <ArchImage
              src="/images/aa-internship.jpg"
              alt="A student taking notes during a live online session on a laptop"
              sizes="(min-width: 1024px) 430px, 330px"
              preload
              objectPosition="50% 60%"
              className="size-full"
            />
            <div aria-hidden="true" className="absolute inset-0 rounded-arch bg-linear-to-b from-brand/40 via-brand/5 via-55% to-brand/5" />
          </div>
        </div>
      </section>

      <section id="value" tabIndex={-1} aria-labelledby="internships-value-title" className={clsx(BAND, "outline-none")}>
        <div className={clsx(SECTION, BLOCK)}>
          <SectionHead
            id="internships-value-title"
            title="The value of an internship"
            lead="Grades show what a student has learned. An internship shows how they use it, and why a subject interests them."
          />
          <div className="grid items-start gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
            <dl className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
              {INTERNSHIP_VALUE.map((item) => (
                <div key={item.title} className="border-t-[3px] border-brand pt-3.5">
                  <dt className="mb-1.5 text-lg leading-snug font-extrabold text-brand">{item.title}</dt>
                  <dd className="leading-relaxed text-ink-muted">{item.text}</dd>
                </div>
              ))}
            </dl>
            <Card tone="navy" className="flex flex-col gap-[18px] p-7 leading-relaxed">
              <h3 className="text-[1.3125rem] leading-snug font-extrabold">Where it fits in an application</h3>
              <p className="text-on-brand-muted">
                <strong className="block text-accent">United Kingdom</strong>
                The UCAS personal statement asks applicants what they have done outside education to prepare for their course, and why it was useful.
              </p>
              <p className="text-on-brand-muted">
                <strong className="block text-accent">United States</strong>
                The Common App lets students list up to 10 activities, and its guidance includes internships.
              </p>
              <p className="border-t border-white/20 pt-4 text-sm text-on-brand-muted">
                An internship supports good grades. It doesn&apos;t replace them or guarantee a university offer.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section aria-labelledby="internships-structure-title" className={clsx(SECTION, BLOCK)}>
        <SectionHead id="internships-structure-title" title="Programme structure" lead="One supervised project, completed in a team over four weeks." />
        <div className="grid items-start gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
          <ol className="border-t-[3px] border-brand">
            {INTERNSHIP_STAGES.map((stage) => (
              <li key={stage.title} className="grid gap-x-5 gap-y-0.5 border-t border-line-strong py-5 first:border-t-0 sm:grid-cols-[130px_1fr]">
                <span className="pt-0.5 text-[0.9375rem] font-bold text-gold-ink">{stage.when}</span>
                <div>
                  <h3 className="mb-1 text-[1.1875rem] leading-snug font-extrabold text-brand">{stage.title}</h3>
                  <p className="leading-relaxed text-ink-muted">{stage.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Card className="px-6 py-2.5">
            <dl className="divide-y divide-line">
              {INTERNSHIP_PROGRAMME_FACTS.map((item) => (
                <div key={item.label} className="py-3.5">
                  <dt className="text-sm text-ink-muted">{item.label}</dt>
                  <dd className="font-bold text-brand">{item.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </section>

      <section id="courses" tabIndex={-1} aria-labelledby="internships-courses-title" className={clsx(BAND, "outline-none")}>
        <div className={clsx(SECTION, BLOCK)}>
          <SectionHead
            id="internships-courses-title"
            title="Areas of interest"
            lead="Choose the field you'd like to explore. Each one runs for four weeks and has its own project."
          />
          <ul className="grid gap-6 md:grid-cols-2">
            {INTERNSHIP_COURSES.map((course) => (
              <Card key={course.slug} as="li" className="flex flex-col gap-3.5 p-6 shadow-[0_10px_30px_rgba(15,49,82,0.06)] sm:p-7">
                <h3 className="text-2xl leading-snug font-extrabold tracking-[-0.01em] text-brand">{course.name}</h3>
                <p className="leading-relaxed text-ink-muted">{course.tagline}</p>
                <dl className="border-t border-line pt-3.5">
                  <dt className="text-sm text-ink-muted">Final project</dt>
                  <dd className="font-semibold">{course.project}</dd>
                </dl>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1.5">
                  <span className="text-ink-muted">4 weeks, 8 live classes</span>
                  <Link href={internshipHref(course.slug)} className={buttonClassName({ size: "lg" })}>
                    View details<span className="sr-only">: {course.name}</span>
                  </Link>
                </div>
              </Card>
            ))}
          </ul>
        </div>
      </section>

      <div className={clsx(SECTION, BLOCK, "grid items-start gap-12 lg:grid-cols-2 lg:gap-14")}>
        <section aria-labelledby="internships-assessment-title">
          <h2 id="internships-assessment-title" className={H2}>
            Assessment
          </h2>
          <p className="mt-3 mb-6 leading-relaxed text-ink-muted">
            Mentors give feedback throughout, so students can improve their work before the final presentation.
          </p>
          <AssessmentSplit />
        </section>
        <section aria-labelledby="internships-safeguarding-title">
          <h2 id="internships-safeguarding-title" className={clsx(H2, "mb-3.5")}>
            Student safeguarding
          </h2>
          <CheckList items={INTERNSHIP_SAFEGUARDING} />
        </section>
      </div>

      <section aria-labelledby="internships-faq-title" className={clsx(SECTION, "pb-12 md:pb-20")}>
        <SectionHead id="internships-faq-title" title="Frequently asked questions" />
        <InternshipFaq />
      </section>

      <NavyPanel titleId="internships-help-title" title="Need help choosing?" text="Tell a consultant what you enjoy at school and they'll help you choose.">
        <EnrolDialog label="Talk to a consultant" title="Talk to a consultant" {...enrolLinks()} />
      </NavyPanel>
    </>
  );
}

function AtAGlance() {
  return (
    <aside
      aria-labelledby="course-glance-title"
      className="relative -mt-7 flex flex-col gap-4 rounded-[24px] border border-line bg-surface p-6 shadow-[0_18px_44px_rgba(15,49,82,0.16)] lg:sticky lg:top-5 lg:col-start-2 lg:row-start-1 lg:-mt-[110px]"
    >
      <h2 id="course-glance-title" className="text-xl font-extrabold text-brand">
        At a glance
      </h2>
      <dl>
        {INTERNSHIP_AT_A_GLANCE.map((item) => (
          <div key={item.label} className="flex justify-between gap-3 border-t border-line py-2.5 text-[0.9375rem]">
            <dt className="shrink-0">{item.label}</dt>
            <dd className="text-right font-bold">{item.value}</dd>
          </div>
        ))}
      </dl>
      <ScrollLink target="enrol" variant="secondary">
        How to enrol
      </ScrollLink>
    </aside>
  );
}

/** One course page. The price appears once, beside "Enrol now". */
export function InternshipCoursePage({ course }: { course: InternshipCourse }) {
  const crumbs = courseCrumbs(course);
  const brief = [
    { label: "You work", text: "In a small team, with a mentor" },
    { label: "You deliver", text: course.deliver },
    { label: "You present", text: course.present },
    { label: "Where it goes", text: "Your own portfolio folder." },
  ];
  return (
    <>
      <JsonLd data={jsonLd({ name: course.seo.title, description: course.seo.description, path: internshipHref(course.slug) }, crumbs)} />
      <section aria-labelledby="course-title" className="bg-brand text-on-brand">
        <div className={clsx(SECTION, "pt-5 pb-14")}>
          <Breadcrumbs items={visibleCrumbs(crumbs)} onBrand />
          <div className="flex max-w-[690px] flex-col gap-[18px]">
            <h1 id="course-title" className={H1}>
              {course.name}
            </h1>
            <p className="text-[1.0625rem] leading-relaxed text-on-brand-muted sm:text-lg">{course.tagline}</p>
            <ul className="flex flex-wrap gap-x-7 gap-y-2 font-semibold">
              <li>Ages 13 to 18</li>
              <li>4 weeks online</li>
              <li>No experience needed</li>
            </ul>
          </div>
        </div>
      </section>

      <div className={clsx(SECTION, "grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14")}>
        <AtAGlance />
        <div className="flex min-w-0 flex-col gap-11 pt-3 pb-6 lg:col-start-1 lg:row-start-1 lg:gap-14 lg:pt-13">
          <section aria-labelledby="course-brief-title">
            <h2 id="course-brief-title" className={clsx(H2, "mb-[18px]")}>
              Project brief
            </h2>
            <Card tone="gold" className="flex flex-col gap-[18px] p-6 sm:p-8">
              <p className="text-[1.1875rem] leading-normal font-semibold text-brand">{course.brief}</p>
              <dl className="grid gap-y-3">
                {brief.map((item) => (
                  <div key={item.label} className="grid gap-x-5 sm:grid-cols-[150px_1fr]">
                    <dt className="font-bold text-gold-ink">{item.label}</dt>
                    <dd>{item.text}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </section>

          <section aria-labelledby="course-outcomes-title">
            <h2 id="course-outcomes-title" className={clsx(H2, "mb-3")}>
              Learning outcomes
            </h2>
            <CheckList items={course.outcomes} />
          </section>

          <section aria-labelledby="course-modules-title">
            <h2 id="course-modules-title" className={clsx(H2, "mb-2")}>
              Weekly modules
            </h2>
            <p className="mb-5 leading-relaxed text-ink-muted">2 live classes a week, 60 to 75 minutes each. Every class ends with a completed piece of work.</p>
            <div className="flex flex-col gap-3.5">
              {course.weeks.map((week, weekIndex) => (
                <details key={week.title} open={weekIndex === 0} className="group rounded-[18px] border border-line bg-surface">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-[18px] px-5 py-5 [&::-webkit-details-marker]:hidden">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-semibold text-gold-ink">Week {weekIndex + 1}</span>
                      <span className="text-[1.0625rem] font-bold text-brand">{week.title}</span>
                    </span>
                    <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-brand transition-transform group-open:rotate-180" />
                  </summary>
                  {week.classes.map((item, classIndex) => (
                    <div key={item.title} className="flex flex-col items-start gap-1.5 border-t border-line px-5 py-[18px]">
                      <h3 className="text-[1.1875rem] leading-snug font-extrabold text-brand">
                        Class {weekIndex * 2 + classIndex + 1}: {item.title}
                      </h3>
                      <p className="leading-relaxed text-ink-muted">{item.text}</p>
                      <p className="rounded-[10px] bg-brand-soft px-3 py-2 text-[0.9375rem] font-semibold">Completed work: {item.completedWork}</p>
                    </div>
                  ))}
                </details>
              ))}
            </div>
          </section>

          <section aria-labelledby="course-tools-title">
            <h2 id="course-tools-title" className={clsx(H2, "mb-4")}>
              Tools used
            </h2>
            <ul className="flex flex-wrap gap-2">
              {course.tools.map((tool) => (
                <li key={tool} className="rounded-full bg-brand-soft px-3.5 py-1.5 text-[0.9375rem] font-semibold text-brand">
                  {tool}
                </li>
              ))}
            </ul>
            <p className="mt-3 leading-relaxed text-ink-muted">All free. In a mentor demo, the mentor shows the tool and you watch.</p>
          </section>

          <section aria-labelledby="course-assessment-title">
            <h2 id="course-assessment-title" className={clsx(H2, "mb-5")}>
              Assessment and certificate
            </h2>
            <AssessmentSplit />
            <p className="mt-[18px] leading-relaxed text-ink-muted">
              On completion, you receive a certificate of completion, along with a portfolio of everything you made.
            </p>
          </section>

          <section aria-labelledby="course-safeguarding-title">
            <h2 id="course-safeguarding-title" className={clsx(H2, "mb-3")}>
              Student safeguarding
            </h2>
            <CheckList items={INTERNSHIP_SAFEGUARDING} />
          </section>

          <section aria-labelledby="course-faq-title">
            <h2 id="course-faq-title" className={clsx(H2, "mb-4")}>
              Frequently asked questions
            </h2>
            <InternshipFaq />
          </section>
        </div>
      </div>

      <div className="pt-8">
        <NavyPanel
          id="enrol"
          titleId="course-enrol-title"
          title={`Enrol in ${course.name}`}
          text="A consultant confirms your class dates, answers your questions and agrees the payment with your parent. No payment is taken on this website."
        >
          <div className="flex flex-wrap items-center gap-x-[22px] gap-y-3">
            <span className="text-[2rem] font-extrabold whitespace-nowrap text-on-brand">{INTERNSHIP_PRICE}</span>
            <EnrolDialog label="Enrol now" title={`Enrol in ${course.name}`} {...enrolLinks(course)} />
          </div>
        </NavyPanel>
      </div>

      <section aria-labelledby="course-others-title" className={clsx(SECTION, "pt-14")}>
        <h2 id="course-others-title" className={clsx(H2, "mb-5")}>
          Other areas of interest
        </h2>
        <ul className="flex flex-wrap gap-3">
          {INTERNSHIP_COURSES.filter((other) => other.slug !== course.slug).map((other) => (
            <li key={other.slug}>
              <Link href={internshipHref(other.slug)} className={buttonClassName({ variant: "secondary", size: "lg" })}>
                {other.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Reads the course from the address. An unknown course is "Page not found" (proxy.ts already answers those with a real 404). */
export async function InternshipCourseFromParams({ params }: { params: Promise<{ course: string }> }) {
  const course = getInternshipCourse((await params).course);
  if (!course) notFound();
  return <InternshipCoursePage course={course} />;
}
