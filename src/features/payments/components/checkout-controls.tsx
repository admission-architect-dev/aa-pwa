"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { NeedsApprovalNote } from "@/features/auth/components/needs-approval";

import { sandboxPay, startCheckout } from "../server/actions";

type Price = { currency: string; label: string };

/**
 * Starts checkout for one product. The browser never sends a price (PAY-01).
 * `waitingForParent` (AUTH-08): Buy is disabled with the reason next to it; the server refuses anyway.
 */
export function BuyForm({ productId, prices, children, waitingForParent = false }: { productId: string; prices: Price[]; children?: React.ReactNode; waitingForParent?: boolean }) {
  const router = useRouter();
  const [currency, setCurrency] = useState(prices[0]?.currency ?? "");
  const [coupon, setCoupon] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await startCheckout({ productId, currency, ...(coupon.trim() ? { couponCode: coupon } : {}), idempotencyKey: key });
      if (!result.ok) {
        setError(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      router.push(result.data.redirectUrl ?? `/payments/${result.data.orderId}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {children}
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {prices.length > 1 ? (
        <label className={LABEL_CLASS}>
          Pay in
          <select value={currency} onChange={(event) => setCurrency(event.target.value)} className={inputClassName()}>
            {prices.map((price) => (
              <option key={price.currency} value={price.currency}>
                {price.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className={LABEL_CLASS}>
        Discount code (optional)
        <input value={coupon} onChange={(event) => setCoupon(event.target.value)} maxLength={30} autoComplete="off" className={inputClassName()} />
      </label>
      <div className="flex flex-col items-start gap-1">
        <Button type="submit" disabled={pending || waitingForParent} aria-describedby={waitingForParent ? `buy-approval-${productId}` : undefined}>
          {pending ? "Starting…" : "Buy"}
        </Button>
        {waitingForParent ? <NeedsApprovalNote id={`buy-approval-${productId}`} /> : null}
      </div>
    </form>
  );
}

/** The sandbox gateway's stand-in payment page (never in production). */
export function SandboxPayButtons({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pay = (outcome: "succeeded" | "failed") =>
    startTransition(async () => {
      const result = await sandboxPay({ orderId, outcome });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      router.replace(`/payments/${orderId}`);
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-3">
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => pay("succeeded")} disabled={pending}>
          Pay (test)
        </Button>
        <Button variant="secondary" onClick={() => pay("failed")} disabled={pending}>
          Simulate a failed payment
        </Button>
      </div>
    </div>
  );
}
