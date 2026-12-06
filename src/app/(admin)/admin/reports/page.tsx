import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { computeReports } from "@/features/admin/server/reports";
import { formatMoney } from "@/features/payments/money";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Reports", description: "Registrations, conversion, revenue and usage." };

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

const list = (record: Record<string, number>) =>
  Object.entries(record)
    .map(([key, count]) => `${key.replace(/_/g, " ")} ${count}`)
    .join(", ") || "none";

async function ReportsContent() {
  const user = await requirePermission("user:read");
  const reports = await computeReports(getServerDeps().clock.now());
  return (
    <div className="mt-6 flex flex-col gap-10">
      <section aria-labelledby="funnel">
        <h2 id="funnel" className="text-xl font-bold tracking-tight">Funnel</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Stat label="Leads" value={reports.funnel.leads} />
          <Stat label="Leads who signed up" value={reports.funnel.leadsConverted} />
          <Stat label="Active students" value={reports.funnel.students} />
          <Stat label="Paying customers" value={reports.funnel.payingCustomers} />
        </div>
      </section>
      <section aria-labelledby="registrations">
        <h2 id="registrations" className="text-xl font-bold tracking-tight">Registrations</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Stat label="All accounts" value={reports.registrations.total} />
          <Stat label="Last 30 days" value={reports.registrations.last30} />
        </div>
        <p className="mt-3 text-sm text-ink-muted">{list(reports.registrations.byRole)}</p>
      </section>
      <section aria-labelledby="revenue">
        <h2 id="revenue" className="text-xl font-bold tracking-tight">Revenue by product, after refunds</h2>
        <table className="mt-4 w-full max-w-2xl text-left">
          <thead>
            <tr className="border-b border-line">
              <th className="py-2">Product</th>
              <th>Orders</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {reports.revenue.map((row) => (
              <tr key={`${row.product}-${row.currency}`} className="border-b border-line">
                <td className="py-2">{row.product}</td>
                <td>{row.orders}</td>
                <td>{formatMoney(row.netMinor, row.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section aria-labelledby="usage">
        <h2 id="usage" className="text-xl font-bold tracking-tight">Usage</h2>
        <ul className="mt-3 flex flex-col gap-1">
          {reports.mocks.map((row) => (
            <li key={row.exam}>
              {row.exam} mock tests completed: {row.completed}
              {row.averageOverall !== null ? `, average overall ${row.averageOverall}` : ""}
            </li>
          ))}
          <li>
            Speaking tests scored: {reports.speaking.done}
            {reports.speaking.averageBand !== null ? `, average band ${reports.speaking.averageBand}` : ""}
          </li>
          <li>Bookings: {list(reports.bookings)}</li>
          <li>Service requests: {list(reports.services)}</li>
        </ul>
      </section>
      <section aria-labelledby="exports">
        <h2 id="exports" className="text-xl font-bold tracking-tight">Exports</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Each file is marked with your account id and recorded in the audit log. Over 10,000 rows needs a Super Admin{user.role === "super_admin" ? " (you are one)" : ""}.
        </p>
        <p className="mt-3 flex flex-wrap gap-2">
          <a href="/api/v1/admin/exports?kind=users" className={buttonClassName({ variant: "secondary" })}>Users (CSV)</a>
          <a href="/api/v1/admin/exports?kind=leads" className={buttonClassName({ variant: "secondary" })}>Leads (CSV)</a>
          <a href="/api/v1/admin/exports?kind=orders" className={buttonClassName({ variant: "secondary" })}>Orders (CSV)</a>
        </p>
      </section>
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Registrations, conversion, revenue and usage." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <ReportsContent />
      </Suspense>
    </>
  );
}
