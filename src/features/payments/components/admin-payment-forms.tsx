"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { formValues } from "@/features/auth/components/field-errors";

import { CURRENCIES, FEATURE_KEYS, PRODUCT_TYPES } from "../constants/payment.constants";
import { createCoupon, createProduct, refundOrder, setCouponActive, setPrice, setProductActive } from "../server/actions";

type Message = { tone: "error" | "success"; text: string } | null;

function useSubmit() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: { message: string; details: { message: string }[] } }>, success: string, onDone?: () => void) => {
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setMessage({ tone: "success", text: success });
      onDone?.();
      router.refresh();
    });
  };
  return { message, pending, run };
}

/** PAY-06: refund with a reason. The server enforces the Admin limit. */
export function RefundForm({ orderId, maxAmount, currency }: { orderId: string; maxAmount: string; currency: string }) {
  const { message, pending, run } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = formValues(event.currentTarget);
    const revokeAccess = new FormData(event.currentTarget).get("revokeAccess") === "on";
    run(() => refundOrder({ orderId, amount: v.amount ?? "", reason: v.reason ?? "", revokeAccess }), "Refund issued.");
  }
  return (
    <form method="post" onSubmit={onSubmit} className="flex max-w-md flex-col gap-3">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <label className={LABEL_CLASS}>
        Amount ({currency}, up to {maxAmount})
        <input name="amount" inputMode="decimal" defaultValue={maxAmount} required className={inputClassName()} />
      </label>
      <label className={LABEL_CLASS}>
        Reason
        <textarea name="reason" required minLength={5} maxLength={500} rows={3} className={`${inputClassName()} py-2`} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="revokeAccess" defaultChecked />
        Remove the access this order gave and cancel future bookings
      </label>
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Refunding…" : "Refund"}</Button>
      </div>
    </form>
  );
}

/** PAY-01: a new product with what it grants. */
export function ProductForm() {
  const { message, pending, run } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const v = formValues(form);
    run(
      () =>
        createProduct({
          sku: v.sku ?? "",
          name: v.name ?? "",
          description: v.description ?? "",
          type: v.type ?? "",
          grants: [{ featureKey: v.featureKey ?? "", quantity: v.quantity ? v.quantity : null, validityDays: v.validityDays ? v.validityDays : null }],
          periodDays: v.periodDays ? v.periodDays : null,
        }),
      "Product created. Now give it a price.",
      () => form.reset(),
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Code<input name="sku" required placeholder="ielts-premium-30" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Name<input name="name" required maxLength={120} className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Description<input name="description" maxLength={1000} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>
        Type
        <select name="type" className={inputClassName()}>
          {Object.entries(PRODUCT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Gives access to
        <select name="featureKey" className={inputClassName()}>
          {Object.entries(FEATURE_KEYS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>How many uses (empty = unlimited)<input name="quantity" inputMode="numeric" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Valid for days (empty = no expiry)<input name="validityDays" inputMode="numeric" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Subscription period in days<input name="periodDays" inputMode="numeric" className={inputClassName()} /></label>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Create product</Button></div>
    </form>
  );
}

export function PriceForm({ productId }: { productId: string }) {
  const { message, pending, run } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = formValues(event.currentTarget);
    run(() => setPrice({ productId, currency: v.currency ?? "PKR", amount: v.amount ?? "" }), "Price saved.");
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <label className={LABEL_CLASS}>
        Currency
        <select name="currency" className={inputClassName()}>
          {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>Amount<input name="amount" inputMode="decimal" required className={`${inputClassName()} w-32`} /></label>
      <Button type="submit" variant="secondary" disabled={pending}>Set price</Button>
      {message ? <span className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-ink-muted"}>{message.text}</span> : null}
    </form>
  );
}

export function ActiveToggle({ kind, id, active }: { kind: "product" | "coupon"; id: string; active: boolean }) {
  const { pending, run } = useSubmit();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() => run(() => (kind === "product" ? setProductActive({ productId: id, active: !active }) : setCouponActive({ couponId: id, active: !active })), active ? "Turned off." : "Turned on.")}
    >
      {active ? "Turn off" : "Turn on"}
    </Button>
  );
}

/** PAY-04 coupon. */
export function CouponForm() {
  const { message, pending, run } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const v = formValues(form);
    const data = new FormData(form);
    run(
      () =>
        createCoupon({
          code: v.code ?? "",
          kind: v.kind ?? "percent",
          value: v.value ?? "",
          currency: v.kind === "fixed" ? (v.currency ?? null) : null,
          productIds: [],
          minOrder: v.minOrder ?? "",
          startsAt: null,
          endsAt: v.endsAt ? new Date(`${v.endsAt}T23:59:59+05:00`).toISOString() : null,
          maxUses: v.maxUses ? v.maxUses : null,
          maxUsesPerUser: v.maxUsesPerUser ? v.maxUsesPerUser : null,
          firstPurchaseOnly: data.get("firstPurchaseOnly") === "on",
        }),
      "Coupon created.",
      () => form.reset(),
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-3">
      {message ? <div className="sm:col-span-3"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Code<input name="code" required className={`${inputClassName()} uppercase`} /></label>
      <label className={LABEL_CLASS}>
        Type
        <select name="kind" className={inputClassName()}>
          <option value="percent">Percent off</option>
          <option value="fixed">Amount off</option>
        </select>
      </label>
      <label className={LABEL_CLASS}>Value<input name="value" required inputMode="decimal" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>
        Currency (amount off only)
        <select name="currency" className={inputClassName()}>
          {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
        </select>
      </label>
      <label className={LABEL_CLASS}>Minimum order<input name="minOrder" inputMode="decimal" className={inputClassName()} /></label>
      <DateField name="endsAt" label="Last day" />
      <label className={LABEL_CLASS}>Total uses<input name="maxUses" inputMode="numeric" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Uses per person<input name="maxUsesPerUser" inputMode="numeric" className={inputClassName()} /></label>
      <label className="flex items-center gap-2 self-end pb-3"><input type="checkbox" name="firstPurchaseOnly" />First purchase only</label>
      <div className="sm:col-span-3"><Button type="submit" disabled={pending}>Create coupon</Button></div>
    </form>
  );
}
