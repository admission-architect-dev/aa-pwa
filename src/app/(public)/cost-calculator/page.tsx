import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { CostCalculator } from "@/features/cost/components/cost-calculator";
import { getCachedCostOptions } from "@/features/cost/server/cost-queries";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "UK student living cost calculator",
  description:
    "Estimate your monthly living costs as a student in the UK, covering housing, food, transport and personal spending. A free tool; tuition fees aren't included.",
  path: "/cost-calculator",
});

const counsellorLink = (
  <Link href="/contact?utm_source=cost-calculator" className="font-semibold text-brand-strong">
    Talk to a counsellor
  </Link>
);

async function Calculator() {
  // Request time, so builds don't need the database; the rates themselves are cached.
  await connection();
  let options;
  try {
    options = await getCachedCostOptions(UK_COST_STRUCTURE.country);
  } catch (error) {
    // Framework signals pass through. Errors from a cached function lose their class here,
    // so anything else is treated as "unavailable" rather than breaking the whole page.
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "cost.options_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return <EmptyState title="The calculator is unavailable right now" description="Please try again in a few minutes." action={counsellorLink} />;
  }
  if (!options) {
    return <EmptyState title="The calculator is coming soon" description="We're finalising our UK rates. A counsellor can give you a cost estimate in the meantime." action={counsellorLink} />;
  }
  return <CostCalculator options={options} />;
}

export default function CostCalculatorPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="UK living cost calculator"
        description="Estimate your monthly costs as a student in the UK: housing, food, transport and personal spending. Tuition isn't included."
      />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading the calculator…</p>}>
          <Calculator />
        </Suspense>
      </div>
    </div>
  );
}
