import clsx from "clsx";
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { JsonLd } from "@/components/seo/json-ld";
import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { CONTACT } from "@/config/contact";
import { Breadcrumbs, H2, SECTION } from "@/features/destinations/components/shared";
import { tutorHref } from "@/features/test-prep-tutor/constants/tutor.constants";
import { webPageWithBreadcrumbs } from "@/lib/seo/json-ld";

import { examOf, examPage } from "../content";
import { EXAM_MENU, examHref, type ExamSlug, PRACTICE_TESTS_PATH } from "../exams";
import { EXAM_SEO, LIST_SEO } from "../seo";
import { liveFreeTest } from "../server";
import { ExamPicker } from "./exam-picker";
import { OfficialPracticeLink, StudyPlan } from "./study-plan";

const H1 = "text-[2.25rem] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance text-on-brand md:text-[clamp(40px,4.6vw,56px)]";
const TEXT_LINK = "font-semibold text-link underline underline-offset-2";
const crumbs = (last?: { name: string; path: string }) => [{ name: "Home", path: "/" }, { name: "Practice tests", path: PRACTICE_TESTS_PATH }, ...(last ? [last] : [])];
const shown = (items: { name: string; path: string }[]) => items.map((item, index) => (index === items.length - 1 ? { name: item.name } : { name: item.name, href: item.path }));

const JOIN_MESSAGE = "Hello, I'd like to join IELTS Prep. Please tell me how it works.";
export const JOIN_IELTS_PREP_HREF = `${CONTACT.whatsappHref}?text=${encodeURIComponent(JOIN_MESSAGE)}`;

/** Start button when the exam's free test is published, "Coming soon" when it isn't. Asked on every visit. */
export async function StartOrSoon({ slug }: { slug: ExamSlug }) {
  await connection();
  let test: Awaited<ReturnType<typeof liveFreeTest>> = null;
  try {
    test = await liveFreeTest(examOf(slug));
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "practice_tests.live_check_failed", error: error instanceof Error ? error.message : "unknown" }));
  }
  if (!test) return <p className="font-bold">Coming soon. Until then, use the free official practice below.</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      {test.label ? <StatusPill tone="warning" className="whitespace-normal!">{test.label}</StatusPill> : null}
      {/* Signed-out students log in or join first, then come back to this test. */}
      <Link href={`/mock-tests/${test.id}`} prefetch={false} className={buttonClassName({ size: "lg" })}>Start free practice test</Link>
    </div>
  );
}

/** The two IELTS parts whose length isn't fixed. The bars use the number of minutes in the data. */
const minutesText = (slug: ExamSlug, part: string, minutes: number) => `${slug === "ielts" && part === "Listening" ? "About 30" : slug === "ielts" && part === "Speaking" ? "11 to 14" : minutes} minutes`;

/** /practice-tests/ielts and the other five. The text is the owner's (data/test-pages.json). */
export function ExamPage({ slug }: { slug: ExamSlug }) {
  const page = examPage(slug);
  const ielts = slug === "ielts";
  const longest = Math.max(...page.realTestParts.map((part) => part.minutes));
  const trail = crumbs({ name: page.name, path: examHref(slug) });
  return (
    <>
      <JsonLd data={webPageWithBreadcrumbs({ name: page.name, description: EXAM_SEO[slug].description, path: examHref(slug) }, trail)} />
      <section aria-labelledby="exam-title" className="bg-brand text-on-brand">
        <div className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-14")}>
          <Breadcrumbs items={shown(trail)} onBrand />
          <h1 id="exam-title" className={H1}>{page.name}</h1>
          <p className="mt-4 mb-8 max-w-[640px] text-lg leading-relaxed text-on-brand-muted">{page.intro}</p>
          <ExamPicker slug={slug} />
        </div>
      </section>

      <div className={clsx(SECTION, "grid gap-10 py-14 md:py-16 lg:grid-cols-[1.7fr_1fr]")}>
        <div className="grid gap-x-12 gap-y-8 self-start sm:grid-cols-2">
          <section><h2 className="text-xl font-bold text-brand">What is it used for?</h2><p className="mt-2 leading-relaxed">{page.usedFor}</p></section>
          <section><h2 className="text-xl font-bold text-brand">Why does it matter?</h2><p className="mt-2 leading-relaxed">{page.whyItMatters}</p></section>
          <section><h2 className="text-xl font-bold text-brand">How does it help your profile?</h2><ul className="mt-2 flex list-disc flex-col gap-1 pl-5">{page.howItHelps.map((line) => <li key={line}>{line}</li>)}</ul></section>
          <section>
            <h2 className="text-xl font-bold text-brand">Do you need it?</h2>
            <p className="mt-2 leading-relaxed">{page.whoShouldTakeIt}</p>
            <p className="mt-2 leading-relaxed"><strong>Good to know:</strong> {page.goodToKnow}</p>
          </section>
        </div>
        <dl className="flex flex-col gap-4 self-start rounded-[22px] bg-brand-soft p-6">
          {page.facts.map((fact) => <div key={fact.label}><dt className="text-sm text-ink-muted">{fact.label}</dt><dd className="font-bold">{fact.value}</dd></div>)}
        </dl>
      </div>

      <section aria-labelledby="real-test" className="border-y border-line bg-canvas">
        <div className={clsx(SECTION, "py-14 md:py-16")}>
          <h2 id="real-test" className={H2}>What&apos;s in the real test</h2>
          <ul className="mt-6 flex flex-col gap-4">
            {page.realTestParts.map((part) => (
              <li key={part.part} className="grid gap-x-5 gap-y-1.5 sm:grid-cols-[13rem_1fr_13rem] sm:items-center">
                <span className="font-bold">{part.part}</span>
                <span aria-hidden="true" className="h-5 overflow-hidden rounded-md bg-line sm:order-none"><span className="block h-full rounded-md bg-link" style={{ width: `${(part.minutes / longest) * 100}%` }} /></span>
                <span>{minutesText(slug, part.part, part.minutes)}<span className="block text-sm text-ink-muted">{part.what}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-muted">Format from <a href={page.source.href} target="_blank" rel="noopener noreferrer" className="underline">{page.source.label}<span className="sr-only"> (opens in a new tab)</span></a>. We aren&apos;t connected to the exam&apos;s owner.</p>
        </div>
      </section>

      <section aria-labelledby="practise" className={clsx(SECTION, "py-14 md:py-16")}>
        <h2 id="practise" className={H2}>Practise with us</h2>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-4 rounded-[22px] border border-line bg-surface p-6">
            <h3 className="text-xl font-bold text-brand">Practice test</h3>
            <p>Learn what the test feels like. Free with an account, one attempt.</p>
            <ul className="flex list-disc flex-col gap-1 pl-5">{page.ourPracticeTest.map((line) => <li key={line}>{line}</li>)}</ul>
            <Suspense fallback={<p className="min-h-13 text-ink-muted">Checking if it&apos;s open…</p>}><StartOrSoon slug={slug} /></Suspense>
            <p className="text-sm text-ink-muted">It&apos;s for practice only and doesn&apos;t give an official score.</p>
          </div>
          <div className="flex flex-col gap-4 rounded-[22px] bg-brand-soft p-6">
            <h3 className="text-xl font-bold text-brand">More free practice</h3>
            <p>Official practice: <OfficialPracticeLink slug={slug} className={TEXT_LINK} /></p>
            {ielts ? <p><Link href="/ielts-sample" className={TEXT_LINK}>Free IELTS reading test</Link></p> : null}
            <p>
              You can also practise with our <Link href={tutorHref(examOf(slug))} prefetch={false} className={TEXT_LINK}>AI tutor</Link>
              {ielts ? <>, and record answers in <Link href="/speaking" prefetch={false} className={TEXT_LINK}>Speaking practice</Link></> : null}. You need a free account.
            </p>
          </div>
        </div>
      </section>

      <div className="border-t border-line bg-canvas">
        <div className={clsx(SECTION, "py-14 md:py-16")}>
          <StudyPlan slug={slug} />
          {ielts ? (
            <div className="mt-10 flex flex-col items-start gap-4 rounded-[22px] bg-brand p-6 text-on-brand sm:flex-row sm:items-center sm:justify-between">
              <div><h2 className="text-xl font-bold text-white">Want help with this plan?</h2><p className="mt-1 text-on-brand-muted">Send us a WhatsApp message and we&apos;ll tell you how IELTS Prep works.</p></div>
              <a href={JOIN_IELTS_PREP_HREF} target="_blank" rel="noopener noreferrer" className={clsx(buttonClassName({ variant: "gold", size: "lg" }), "whitespace-nowrap")}><MessageCircle aria-hidden="true" className="size-5" />Join IELTS Prep<span className="sr-only"> (opens WhatsApp)</span></a>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** /practice-tests: the six exams on one short page. */
export function PracticeTestsList() {
  const trail = crumbs();
  return (
    <>
      <JsonLd data={webPageWithBreadcrumbs({ name: LIST_SEO.title, description: LIST_SEO.description, path: PRACTICE_TESTS_PATH }, trail)} />
      <section aria-labelledby="tests-title" className="bg-brand text-on-brand">
        <div className={clsx(SECTION, "pt-6 pb-12 sm:pt-8 md:pb-14")}>
          <Breadcrumbs items={shown(trail)} onBrand />
          <h1 id="tests-title" className={H1}>Practice tests</h1>
          <p className="mt-4 max-w-[640px] text-lg leading-relaxed text-on-brand-muted">Choose a test to see what it&apos;s for, how it helps your application and how to prepare for it.</p>
        </div>
      </section>
      <ul className={clsx(SECTION, "grid gap-4 py-14 sm:grid-cols-2 md:py-16 lg:grid-cols-3")}>
        {EXAM_MENU.map((exam) => (
          <li key={exam.slug}>
            <Link href={examHref(exam.slug)} className="flex h-full flex-col gap-2 rounded-[18px] border border-line bg-surface p-5 no-underline hover:border-brand">
              <span className="text-xl font-bold text-brand">{exam.name}</span>
              <span className="text-ink-muted">{exam.line}</span>
              <span className="mt-auto pt-2 font-semibold text-link">Test guide and study plan</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className={clsx(SECTION, "pb-14")}>Short on time? Try our <Link href="/ielts-sample" className={TEXT_LINK}>free IELTS reading test</Link>. You don&apos;t need an account.</p>
    </>
  );
}
