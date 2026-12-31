import Link from "next/link";
import clsx from "clsx";

import { JsonLd } from "@/components/seo/json-ld";
import { Card } from "@/components/ui/card";
import { FaqSection, H2, SECTION } from "@/features/destinations/components/shared";
import { UK_STUDENT_VISA_MONEY } from "@/features/destinations/data/destinations";
import { type FaqItem, faqPageJsonLd } from "@/lib/seo/json-ld";

const VISA_GUIDE_HREF = "/guides/uk-student-visa-step-by-step";
export const VISA_MONEY_ID = "visa-money";

const { londonPerMonth, elsewherePerMonth, maxMonths, heldDays } = UK_STUDENT_VISA_MONEY;

const INCLUDED = [
  { title: "Housing", text: "Your own apartment, a shared house or university halls." },
  { title: "Food", text: "Groceries and eating out." },
  { title: "Transport and daily life", text: "Your commute, mobile plan and entertainment." },
  { title: "Personal spending", text: "Clothing and personal items." },
] as const;

/** General advice only: no amounts or savings we can't back up. */
const TIPS = [
  { title: "Share a home", text: "Splitting rent and bills with other students usually costs less than living alone." },
  { title: "Cook more often", text: "Plan your meals for the week and keep eating out for special days." },
  { title: "Travel like a student", text: "Walk or cycle where you can, and ask about student discounts on buses and trains." },
  { title: "Buy second-hand", text: "Look for used books, furniture and kitchen things before you buy new ones." },
] as const;

/** Shown on the page and in its FAQPage JSON-LD, so the two always match. */
export const COST_FAQ: readonly FaqItem[] = [
  {
    question: "Is tuition included in the calculator?",
    answer: "No. The calculator covers housing, food, transport and personal spending. Tuition depends on your university and course, so check the fee on the course page.",
  },
  {
    question: "How much money must I show for a UK Student visa?",
    answer: `You show living costs on top of the rest of your first year's tuition, as stated on your CAS, the confirmation your university sends you. The living costs are ${londonPerMonth} a month in London or ${elsewherePerMonth} a month elsewhere, for up to ${maxMonths} months. You must hold all of this money for ${heldDays} days in a row.`,
  },
  {
    question: "Is the visa amount what I will really spend?",
    answer: "Not exactly. The visa amount is a set figure that you must show before you travel. What you really spend can be higher or lower, depending on your city, your home and your habits.",
  },
  {
    question: "Do I need an account to use the calculator?",
    answer: "No. It's free, you don't need to sign up, and your answers stay in your browser.",
  },
];

/** Beside the calculator, so nobody takes its estimate for the amount the visa asks for. */
export function EstimateNote() {
  return (
    <p className="mt-6 max-w-3xl border-l-2 border-accent pl-4 text-ink-muted">
      <strong className="font-semibold text-ink">This is an estimate of your living costs, not the amount the visa asks for.</strong>{" "}
      <a href={`#${VISA_MONEY_ID}`} className="font-semibold text-link underline underline-offset-2">
        See what you must show for a UK Student visa
      </a>
      .
    </p>
  );
}

const LINK = "inline-flex min-h-11 items-center self-start font-bold text-link underline-offset-2 hover:underline";

/** The text under the calculator. Rendered on the server, so it reads the same without JavaScript. */
export function CostGuide() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [faqPageJsonLd(COST_FAQ)] }} />
      <section aria-labelledby="cost-includes-title" className={clsx(SECTION, "grid gap-8 pt-10 pb-16 md:pt-14 md:pb-20 lg:grid-cols-3")}>
        <div className="flex flex-col gap-3">
          <h2 id="cost-includes-title" className={H2}>
            What the calculator includes
          </h2>
          <p className="leading-relaxed text-ink-muted">Everyday living costs for one student, for one month. Tuition isn&apos;t included.</p>
        </div>
        <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:col-span-2">
          {INCLUDED.map((item) => (
            <div key={item.title} className="border-t border-line pt-4">
              <dt className="text-lg font-bold text-brand">{item.title}</dt>
              <dd className="mt-1 leading-relaxed text-ink-muted">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id={VISA_MONEY_ID} aria-labelledby="cost-visa-title" className="scroll-mt-24 border-y border-line bg-canvas">
        <div className={clsx(SECTION, "grid gap-8 py-14 lg:grid-cols-3")}>
          <h2 id="cost-visa-title" className={H2}>
            What you must show for a UK Student visa
          </h2>
          <div className="flex flex-col gap-5 lg:col-span-2">
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                { place: "In London", amount: londonPerMonth },
                { place: "Anywhere else in the UK", amount: elsewherePerMonth },
              ].map((item) => (
                <Card key={item.place} className="p-5 sm:p-6">
                  <dt className="font-semibold text-ink-muted">{item.place}</dt>
                  <dd className="mt-1 text-2xl font-extrabold text-brand">
                    {item.amount} <span className="text-base font-semibold text-ink-muted">a month</span>
                  </dd>
                </Card>
              ))}
            </dl>
            <p className="leading-relaxed text-ink-muted">
              You show this for up to {maxMonths} months, on top of the rest of your first year&apos;s tuition as stated on your CAS. The money must be held for {heldDays} days in a row.
            </p>
            <p className="leading-relaxed text-ink-muted">This is what the visa asks for. Your real spending can be higher or lower.</p>
            <Link href={VISA_GUIDE_HREF} className={LINK}>
              Read our UK Student visa guide
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="cost-tips-title" className={clsx(SECTION, "flex flex-col gap-6 pt-16 md:pt-20")}>
        <h2 id="cost-tips-title" className={H2}>
          Ways to spend less
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TIPS.map((tip) => (
            <Card key={tip.title} as="li" className="flex flex-col gap-2 p-5 sm:p-6">
              <h3 className="text-lg font-bold text-brand">{tip.title}</h3>
              <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{tip.text}</p>
            </Card>
          ))}
        </ul>
      </section>

      <FaqSection id="cost-faq-title" title="Questions about UK living costs" faq={COST_FAQ} />

      <nav aria-labelledby="cost-next-title" className={clsx(SECTION, "flex flex-col gap-2 pb-16 md:pb-20")}>
        <h2 id="cost-next-title" className="text-lg font-bold text-brand">
          Read next
        </h2>
        <Link href="/study-in/uk" className={LINK}>
          Our guide to studying in the UK
        </Link>
        <Link href="/insights/what-studying-in-the-uk-really-costs" className={LINK}>
          What studying in the UK really costs
        </Link>
      </nav>
    </>
  );
}
