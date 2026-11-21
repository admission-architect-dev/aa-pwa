import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { CostCalculator } from "@/features/cost/components/cost-calculator";
import { getCachedCostOptions } from "@/features/cost/server/cost-queries";
import { AppError } from "@/lib/errors/app-error";

export const metadata: Metadata = {
  title: "UK student living cost calculator",
  description: "Estimate your monthly living costs as a student in the UK: housing, food, transport and personal spending. Tuition isn't included.",
  alternates: { canonical: "/cost-calculator" },
};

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
    if (error instanceof AppError && error.code === "DEPENDENCY_UNAVAILABLE") {
      return <EmptyState title="The calculator is unavailable right now" description="Please try again in a few minutes." action={counsellorLink} />;
    }
    throw error;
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
