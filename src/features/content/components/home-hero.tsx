import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";

const PLAN_STEPS = [
  "Shortlist universities that fit you",
  "Estimate your costs",
  "Prepare for your tests",
  "Get your documents ready",
  "Send your applications",
] as const;

export function HomeHero() {
  const join = getJoinLink();
  return (
    <section aria-labelledby="home-hero-title" className="bg-surface">
      <div className="mx-auto grid max-w-content gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-brand">
            Your admission, planned
          </p>
          <h1
            id="home-hero-title"
            className="mt-3 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl"
          >
            Build your path to the right university
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-muted">
            Start planning today with our free tools: estimate your costs, try an IELTS reading test and ask our AI
            assistant. More of Admission Architect opens soon.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={join.href} className={buttonClassName({ size: "lg" })}>
              {join.label}
            </Link>
            <Link
              href="/cost-calculator"
              className={buttonClassName({ variant: "secondary", size: "lg" })}
            >
              Estimate your costs
            </Link>
          </div>
        </div>

        <div className="rounded-card border border-line bg-canvas p-6 sm:p-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
            A plan in five steps
          </h2>
          <ol className="mt-5 space-y-4">
            {PLAN_STEPS.map((step, index) => (
              <li key={step} className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-on-brand"
                >
                  {index + 1}
                </span>
                <span className="font-medium">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
