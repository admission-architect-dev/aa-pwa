import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { isWaitingForParent, NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { formatDate, OrderStatusBadge } from "@/features/payments/components/order-labels";
import { formatMoney } from "@/features/payments/money";
import { getOwnOrder } from "@/features/payments/server/payment-queries";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Order", description: "Order details and receipts." };

async function OrderContent({ params }: { params: Promise<{ orderId: string }> }) {
  const user = await requireUser();
  const { orderId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(orderId)) notFound();
  const order = await getOwnOrder(user, orderId);
  if (!order) notFound();
  const money = (minor: number) => formatMoney(minor, order.currency);
  return (
    <>
      <PageHeader title={order.productName} description={`Ordered ${formatDate(order.createdAt)}`} actions={<OrderStatusBadge status={order.status} />} />
      <dl className="mt-6 grid max-w-md grid-cols-2 gap-y-2">
        <dt className="text-ink-muted">Price</dt>
        <dd>{money(order.subtotalMinor)}</dd>
        {order.discountMinor > 0 ? (
          <>
            <dt className="text-ink-muted">Discount {order.couponCode ? `(${order.couponCode})` : ""}</dt>
            <dd>−{money(order.discountMinor)}</dd>
          </>
        ) : null}
        <dt className="font-semibold">Total</dt>
        <dd className="font-semibold">{money(order.totalMinor)}</dd>
        {order.refundedMinor > 0 ? (
          <>
            <dt className="text-ink-muted">Refunded</dt>
            <dd>{money(order.refundedMinor)}</dd>
          </>
        ) : null}
      </dl>
      {order.status === "pending" && order.isPayer && order.gateway ? (
        isWaitingForParent(user.status) ? (
          // AUTH-08: shown disabled with the reason; the payment server refuses anyway.
          <div className="mt-6 flex flex-col items-start gap-1">
            <span role="link" aria-disabled="true" aria-describedby="pay-approval" className={`${buttonClassName()} cursor-not-allowed opacity-60`}>
              Continue to payment
            </span>
            <NeedsApprovalNote id="pay-approval" />
          </div>
        ) : (
          <Link href={`/payments/${order.gateway}/${order.id}`} className={`${buttonClassName()} mt-6`}>
            Continue to payment
          </Link>
        )
      ) : null}
      {order.status === "failed" ? <p className="mt-6 text-danger">The payment didn&apos;t go through. You can try again from Payments.</p> : null}
      {order.invoices.length > 0 ? (
        <section aria-labelledby="receipts" className="mt-8">
          <h2 id="receipts" className="text-lg font-semibold">Receipts</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {order.invoices.map((invoice) => (
              <li key={invoice.id}>
                <a href={`/api/v1/invoices?id=${invoice.id}`}>
                  {invoice.kind === "invoice" ? "Invoice" : "Credit note"} {invoice.number} (PDF)
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="mt-8">
        <Link href="/payments">Back to payments</Link>
      </p>
    </>
  );
}

export default function OrderPage(props: PageProps<"/payments/[orderId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <OrderContent params={props.params} />
    </Suspense>
  );
}
