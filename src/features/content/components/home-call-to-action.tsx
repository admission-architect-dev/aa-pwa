import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";

export function HomeCallToAction() {
  return (
    <section aria-labelledby="home-cta-title" className="mx-auto max-w-content px-4 sm:px-6">
      <div className="flex flex-col items-start gap-6 rounded-card bg-ink px-6 py-10 text-surface sm:px-10 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 id="home-cta-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Ready to start your plan?
          </h2>
          <p className="mt-2 text-line">
            Create an account to save your shortlist, track documents and book a mentor.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/register" className={buttonClassName({ size: "lg" })}>
            Create an account
          </Link>
          <Link
            href="/contact"
            className="inline-flex min-h-12 items-center rounded-lg px-6 font-semibold text-surface underline-offset-4 hover:underline"
          >
            Talk to us
          </Link>
        </div>
      </div>
    </section>
  );
}
