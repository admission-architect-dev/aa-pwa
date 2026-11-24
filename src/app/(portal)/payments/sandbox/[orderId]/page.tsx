import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SandboxPayButtons } from "@/features/payments/components/checkout-controls";
import { formatMoney } from "@/features/payments/money";
import { sandboxAllowed } from "@/features/payments/server/gateways";
import { getOwnOrder } from "@/features/payments/server/payment-queries";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Test payment", robots: { index: false } };

/** PAY-03 sandbox gateway's hosted page. No card details: it only stands in for a real gateway. */
async function SandboxContent({ params }: { params: Promise<{ orderId: string }> }) {
  if (!sandboxAllowed(getServerDeps().env)) notFound();
  const user = await requireUser();
  const { orderId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(orderId)) notFound();
  const order = await getOwnOrder(user, orderId);
  if (!order || !order.isPayer) notFound();
  return (
    <>
      <PageHeader title="Test payment" description="This is the test payment page. No money moves and no card is needed." />
      <p className="mt-6 text-lg">
        {order.productName}: <strong>{formatMoney(order.totalMinor, order.currency)}</strong>
      </p>
      <div className="mt-6">
        {order.status === "pending" ? <SandboxPayButtons orderId={order.id} /> : <p className="text-ink-muted">This order is no longer waiting for payment.</p>}
      </div>
    </>
  );
}

export default function SandboxPage(props: PageProps<"/payments/sandbox/[orderId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <SandboxContent params={props.params} />
    </Suspense>
  );
}
