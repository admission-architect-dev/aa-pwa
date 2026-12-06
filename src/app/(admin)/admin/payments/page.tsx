import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import clsx from "clsx";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { formatDate, OrderStatusBadge } from "@/features/payments/components/order-labels";
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderStatus } from "@/features/payments/constants/payment.constants";
import { formatMoney } from "@/features/payments/money";
import { listOrdersForAdmin } from "@/features/payments/server/payment-queries";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Payments", description: "Orders, refunds and the product catalogue." };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Orders({ searchParams }: PageProps) {
  const user = await requirePermission("payment:read");
  const raw = (await searchParams).status;
  const status = typeof raw === "string" && (ORDER_STATUSES as readonly string[]).includes(raw) ? (raw as OrderStatus) : null;
  const orders = await listOrdersForAdmin(status);
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter orders" className="flex flex-wrap gap-2">
          {[null, ...ORDER_STATUSES].map((option) => (
            <Link
              key={option ?? "all"}
              href={option ? `/admin/payments?status=${option}` : "/admin/payments"}
              aria-current={option === status ? "true" : undefined}
              className={clsx("inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold no-underline", option === status ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink-muted hover:border-brand")}
            >
              {option ? ORDER_STATUS_LABELS[option] : "All"}
            </Link>
          ))}
        </nav>
        {user.permissions.has("catalog:manage") ? (
          <Link href="/admin/payments/catalog" className={buttonClassName({ variant: "secondary" })}>
            Products and coupons
          </Link>
        ) : null}
      </div>
      {orders.length === 0 ? (
        <EmptyState title="No orders" description="Orders appear here as people buy." />
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {orders.map((order) => (
            <li key={order.id}>
              <Link href={`/admin/payments/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                <span className="min-w-0">
                  <span className="block font-semibold">{order.productName}</span>
                  <span className="block truncate text-sm text-ink-muted">
                    {order.payerEmail} · {formatDate(order.createdAt)} · {formatMoney(order.totalMinor, order.currency)}
                  </span>
                </span>
                <OrderStatusBadge status={order.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function AdminPaymentsPage(props: PageProps) {
  return (
    <>
      <PageHeader title="Payments" description="Orders, refunds and the product catalogue." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading orders…</p>}>
        <Orders searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
