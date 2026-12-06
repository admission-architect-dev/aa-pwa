import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { isWaitingForParent } from "@/features/auth/components/needs-approval";
import { BuyForm } from "@/features/payments/components/checkout-controls";
import { formatDate, OrderStatusBadge } from "@/features/payments/components/order-labels";
import { PRODUCT_TYPES } from "@/features/payments/constants/payment.constants";
import { formatMoney } from "@/features/payments/money";
import { listProducts } from "@/features/payments/server/catalog";
import { listLiveEntitlements } from "@/features/payments/server/entitlements";
import { listInvoicesForUser } from "@/features/payments/server/invoices";
import { listOwnOrders } from "@/features/payments/server/payment-queries";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "Payments",
  description: "What you've bought, your access and your invoices.",
};

/** Products bought from this page; sessions, services and internships are bought from their own pages. */
const SHOP_TYPES = new Set(["package", "digital", "subscription"]);

async function PaymentsContent() {
  const user = await requireUser();
  const now = getServerDeps().clock.now();
  const [entitlements, orders, invoices, products] = await Promise.all([
    listLiveEntitlements(user.id, now),
    listOwnOrders(user),
    listInvoicesForUser(user.id),
    listProducts(now),
  ]);
  const shop = products.filter((product) => SHOP_TYPES.has(product.type) && product.prices.length > 0);
  return (
    <div className="mt-8 flex flex-col gap-12">
      <section aria-labelledby="access-title">
        <h2 id="access-title" className="text-xl font-bold tracking-tight">Your access</h2>
        {entitlements.length === 0 ? (
          <p className="mt-2 text-ink-muted">You don&apos;t have any paid access yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {entitlements.map((item) => (
              <li key={item.id} className="rounded-card border border-line bg-surface p-4">
                <p className="font-semibold">{item.label}</p>
                <p className="text-sm text-ink-muted">
                  {item.remaining === null ? "Unlimited" : `${item.remaining} left`}
                  {item.expiresAt ? `, until ${formatDate(item.expiresAt)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {shop.length > 0 ? (
        <section aria-labelledby="shop-title">
          <h2 id="shop-title" className="text-xl font-bold tracking-tight">Plans and packages</h2>
          <ul className="mt-4 grid gap-4 lg:grid-cols-2">
            {shop.map((product) => (
              <li key={product.id} className="rounded-card border border-line bg-surface p-5">
                <p className="text-sm font-semibold text-ink-muted">{PRODUCT_TYPES[product.type]}</p>
                <h3 className="text-lg font-bold">{product.name}</h3>
                {product.description ? <p className="mt-1 text-ink-muted">{product.description}</p> : null}
                <p className="mt-2 font-semibold">{product.prices.map((price) => formatMoney(price.amountMinor, price.currency)).join(" or ")}</p>
                <div className="mt-4">
                  <BuyForm productId={product.id} prices={product.prices.map((price) => ({ currency: price.currency, label: formatMoney(price.amountMinor, price.currency) }))} waitingForParent={isWaitingForParent(user.status)} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="orders-title">
        <h2 id="orders-title" className="text-xl font-bold tracking-tight">Orders</h2>
        {orders.length === 0 ? (
          <EmptyState title="No orders yet" description="Things you buy will appear here with their receipts." />
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {orders.map((order) => (
              <li key={order.id}>
                <Link href={`/payments/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                  <span>
                    <span className="block font-semibold">{order.productName}</span>
                    <span className="block text-sm text-ink-muted">
                      {formatDate(order.createdAt)} · {formatMoney(order.totalMinor, order.currency)}
                      {order.forSomeoneElse ? " · for your child" : ""}
                    </span>
                  </span>
                  <OrderStatusBadge status={order.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="invoices-title">
        <h2 id="invoices-title" className="text-xl font-bold tracking-tight">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="mt-2 text-ink-muted">No invoices yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {invoices.map((invoice) => (
              <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="block font-semibold">
                    {invoice.kind === "invoice" ? "Invoice" : "Credit note"} {invoice.number}
                  </span>
                  <span className="block text-sm text-ink-muted">
                    {formatDate(invoice.issuedAt)} · {formatMoney(invoice.totalMinor, invoice.currency)}
                  </span>
                </span>
                <a href={`/api/v1/invoices?id=${invoice.id}`}>Download PDF</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <>
      <PageHeader title="Payments" description="What you've bought, your access and your invoices." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <PaymentsContent />
      </Suspense>
    </>
  );
}
