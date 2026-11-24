import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ActiveToggle, CouponForm, PriceForm, ProductForm } from "@/features/payments/components/admin-payment-forms";
import { FEATURE_KEYS, PRODUCT_TYPES } from "@/features/payments/constants/payment.constants";
import { formatMoney } from "@/features/payments/money";
import { listCoupons, listProducts } from "@/features/payments/server/catalog";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Products and coupons", description: "What people can buy, at what price." };

async function Catalog() {
  await requirePermission("catalog:manage");
  const [products, coupons] = await Promise.all([listProducts(getServerDeps().clock.now(), { includeInactive: true }), listCoupons()]);
  return (
    <div className="mt-6 flex flex-col gap-12">
      <section aria-labelledby="products">
        <h2 id="products" className="text-xl font-bold tracking-tight">Products</h2>
        <ul className="mt-4 flex flex-col gap-4">
          {products.map((product) => (
            <li key={product.id} className="rounded-card border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {product.name} <span className="text-sm font-normal text-ink-muted">({product.sku}, {PRODUCT_TYPES[product.type]})</span>
                  </p>
                  <p className="text-sm text-ink-muted">
                    Gives: {product.grants.map((grant) => `${FEATURE_KEYS[grant.featureKey]}${grant.quantity ? ` ×${grant.quantity}` : ""}${grant.validityDays ? ` for ${grant.validityDays} days` : ""}`).join(", ")}
                  </p>
                  <p className="text-sm">
                    {product.prices.length > 0 ? product.prices.map((price) => formatMoney(price.amountMinor, price.currency)).join(" · ") : "No price yet"}
                    {product.active ? "" : " · turned off"}
                  </p>
                </div>
                <ActiveToggle kind="product" id={product.id} active={product.active} />
              </div>
              <div className="mt-3">
                <PriceForm productId={product.id} />
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-card border border-line bg-surface p-4">
          <h3 className="mb-3 font-semibold">New product</h3>
          <ProductForm />
        </div>
      </section>
      <section aria-labelledby="coupons">
        <h2 id="coupons" className="text-xl font-bold tracking-tight">Coupons</h2>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {coupons.map((coupon) => (
            <li key={coupon.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="font-semibold">{coupon.code}</span>{" "}
                <span className="text-sm text-ink-muted">
                  {coupon.kind === "percent" ? `${coupon.value}% off` : `${formatMoney(coupon.value, coupon.currency ?? "PKR")} off`} · used {coupon.uses}
                  {coupon.maxUses ? ` of ${coupon.maxUses}` : ""}
                  {coupon.holds > 0 ? ` (${coupon.holds} waiting for payment)` : ""}
                  {coupon.active ? "" : " · turned off"}
                </span>
              </span>
              <ActiveToggle kind="coupon" id={coupon.id} active={coupon.active} />
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-card border border-line bg-surface p-4">
          <h3 className="mb-3 font-semibold">New coupon</h3>
          <CouponForm />
        </div>
      </section>
    </div>
  );
}

export default function CatalogPage() {
  return (
    <>
      <PageHeader title="Products and coupons" description="What people can buy, at what price. Super Admin only." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Catalog />
      </Suspense>
    </>
  );
}
