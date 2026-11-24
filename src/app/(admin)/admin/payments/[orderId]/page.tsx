import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { RefundForm } from "@/features/payments/components/admin-payment-forms";
import { formatDate, OrderStatusBadge } from "@/features/payments/components/order-labels";
import { formatMoney } from "@/features/payments/money";
import { getOrderForAdmin } from "@/features/payments/server/payment-queries";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Order", description: "Order details and refunds." };

async function AdminOrder({ params }: { params: Promise<{ orderId: string }> }) {
  const user = await requirePermission("payment:read");
  const { orderId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(orderId)) notFound();
  const order = await getOrderForAdmin(orderId);
  if (!order) notFound();
  const money = (minor: number) => formatMoney(minor, order.currency);
  const refundable = order.totalMinor - order.refundedMinor;
  return (
    <>
      <PageHeader title={order.productName} description={`Order ${order.id}`} actions={<OrderStatusBadge status={order.status} />} />
      {order.flaggedReason ? <p className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-danger">Flagged: {order.flaggedReason}</p> : null}
      <dl className="mt-6 grid max-w-xl grid-cols-[10rem_1fr] gap-y-2">
        <dt className="text-ink-muted">Paid by</dt>
        <dd>{order.payerEmail}</dd>
        {order.payerEmail !== order.beneficiaryEmail ? (
          <>
            <dt className="text-ink-muted">For</dt>
            <dd>{order.beneficiaryEmail}</dd>
          </>
        ) : null}
        <dt className="text-ink-muted">Created</dt>
        <dd>{formatDate(order.createdAt)}</dd>
        <dt className="text-ink-muted">Total</dt>
        <dd>
          {money(order.totalMinor)}
          {order.discountMinor > 0 ? ` (after ${money(order.discountMinor)} off with ${order.couponCode})` : ""}
        </dd>
        <dt className="text-ink-muted">Refunded</dt>
        <dd>{money(order.refundedMinor)}</dd>
        <dt className="text-ink-muted">Gateway</dt>
        <dd>{order.gateway ?? "None (free)"}</dd>
      </dl>
      {order.invoices.length > 0 ? (
        <ul className="mt-6 flex flex-col gap-1">
          {order.invoices.map((invoice) => (
            <li key={invoice.id}>
              <a href={`/api/v1/invoices?id=${invoice.id}`}>
                {invoice.kind === "invoice" ? "Invoice" : "Credit note"} {invoice.number}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {order.refunds.length > 0 ? (
        <section aria-labelledby="refunds" className="mt-8">
          <h2 id="refunds" className="text-lg font-semibold">Refunds</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {order.refunds.map((refund) => (
              <li key={refund.createdAt}>
                {formatDate(refund.createdAt)}: {money(refund.amountMinor)}, {refund.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {user.permissions.has("payment:refund") && ["paid", "partially_refunded"].includes(order.status) && refundable > 0 ? (
        <section aria-labelledby="refund" className="mt-8">
          <h2 id="refund" className="mb-3 text-lg font-semibold">Refund</h2>
          <RefundForm orderId={order.id} maxAmount={(refundable / 100).toFixed(2)} currency={order.currency} />
        </section>
      ) : null}
      <p className="mt-8">
        <Link href="/admin/payments">Back to payments</Link>
      </p>
    </>
  );
}

export default function AdminOrderPage(props: PageProps<"/admin/payments/[orderId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <AdminOrder params={props.params} />
    </Suspense>
  );
}
