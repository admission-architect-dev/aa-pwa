import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { requirePermission } from "@/lib/auth/require";
import { spendSummary } from "@/lib/guard/guard-jobs";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Spending", description: "What paid services cost this month, and who uses them most." };

const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

async function Spend() {
  await requirePermission("settings:manage");
  const summary = await spendSummary(getServerDeps().clock.now());
  return (
    <div className="mt-6 flex flex-col gap-10">
      <p className="text-sm">
        Costs are estimates from usage; check them against provider invoices each month. Budgets and the kill switch are in{" "}
        <Link href="/admin/settings" className="font-semibold text-brand-strong underline">
          Settings
        </Link>
        .
      </p>
      <section aria-labelledby="month" className="grid gap-3 sm:grid-cols-3">
        <h2 id="month" className="sr-only">
          This month
        </h2>
        {summary.providers.map((provider) => (
          <div key={provider.provider} className="rounded-card border border-line bg-surface p-4">
            <p className="text-sm text-ink-muted">{provider.label}</p>
            <p className="text-2xl font-semibold">{usd(provider.spentMicro)}</p>
            <p className={`text-sm ${provider.percent >= 80 ? "font-semibold text-danger" : "text-ink-muted"}`}>
              {provider.percent}% of {usd(provider.budgetMicro)} ({summary.month})
            </p>
          </div>
        ))}
      </section>
      <section aria-labelledby="daily" className="flex flex-col gap-2">
        <h2 id="daily" className="text-lg font-semibold">
          Last 14 days
        </h2>
        {summary.daily.length === 0 ? (
          <p className="text-ink-muted">No paid usage yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-2">Day</th>
                  <th>AI</th>
                  <th>Speech</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                {summary.daily.map((row) => (
                  <tr key={row.day} className="border-b border-line">
                    <td className="py-2">{row.day}</td>
                    <td>{usd(row.ai)}</td>
                    <td>{usd(row.speech)}</td>
                    <td>{usd(row.email)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="top" className="flex flex-col gap-2">
        <h2 id="top" className="text-lg font-semibold">
          Top 20 users this month
        </h2>
        {summary.topUsers.length === 0 ? <p className="text-ink-muted">Nobody yet.</p> : null}
        <ol className="list-decimal pl-5 text-sm">
          {summary.topUsers.map((user) => (
            <li key={user.userId}>
              <Link href={`/admin/users/${user.userId}`} className="underline">
                {user.name}
              </Link>{" "}
              · {usd(user.costMicro)}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/** GUARD-12: daily spend per provider and the top 20 users by spend. */
export default function SpendPage() {
  return (
    <>
      <PageHeader title="Spending" description="What paid services cost this month, and who uses them most." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Spend />
      </Suspense>
    </>
  );
}
