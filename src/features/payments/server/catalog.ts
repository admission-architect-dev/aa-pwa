import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";

import { CURRENCIES, type Currency, FEATURE_KEY_LIST, type FeatureKey, PRODUCT_TYPE_LIST, type ProductType, SHOP_TYPES } from "../constants/payment.constants";
import { toMinor } from "../money";
import { CouponModel, PriceModel, type PriceRecord, ProductModel, type ProductRecord } from "./payment.model";

/** PAY-01: the price that applies now for a product in a currency, or null. */
export async function activePrice(productId: string, currency: Currency, now: Date): Promise<PriceRecord | null> {
  return PriceModel.findOne({
    productId,
    currency,
    validFrom: op({ $lte: now }),
    $or: [{ validTo: null }, { validTo: op({ $gt: now }) }],
  })
    .sort({ validFrom: -1 })
    .lean();
}

export type ProductView = {
  id: string;
  sku: string;
  name: string;
  description: string;
  type: ProductType;
  prices: { currency: Currency; amountMinor: number }[];
};

/** Active products with their current prices (for the shop and admin). */
export async function listProducts(now: Date, options: { includeInactive?: boolean } = {}): Promise<(ProductView & { active: boolean; grants: ProductRecord["grants"] })[]> {
  const products = await ProductModel.find(options.includeInactive ? {} : { active: true }).sort({ type: 1, name: 1 }).lean();
  return Promise.all(
    products.map(async (product) => {
      const prices = (await Promise.all(CURRENCIES.map((currency) => activePrice(product._id, currency, now)))).filter(
        (price): price is PriceRecord => price !== null,
      );
      return {
        id: product._id,
        sku: product.sku,
        name: product.name,
        description: product.description,
        type: product.type,
        active: product.active,
        grants: product.grants,
        prices: prices.map((price) => ({ currency: price.currency, amountMinor: price.amountMinor })),
      };
    }),
  );
}

/**
 * True when a student can buy one of these features on /payments now: an active
 * product that grants it and has a current price. Premium links and messages show
 * only then (owner, 24 Dec 2026). Never an access check: that's hasEntitlement.
 */
export async function isForSale(featureKeys: readonly FeatureKey[], now: Date): Promise<boolean> {
  const products = await ProductModel.find({ active: true, type: op({ $in: [...SHOP_TYPES] }), "grants.featureKey": op({ $in: [...featureKeys] }) }, { _id: 1 }).lean();
  if (products.length === 0) return false;
  return Boolean(
    await PriceModel.exists({
      productId: op({ $in: products.map((product) => product._id) }),
      validFrom: op({ $lte: now }),
      $or: [{ validTo: null }, { validTo: op({ $gt: now }) }],
    }),
  );
}

const productSchema = z.object({
  sku: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,50}$/, "Use 3–50 lowercase letters, numbers or dashes"),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000),
  type: z.enum(PRODUCT_TYPE_LIST),
  grants: z
    .array(
      z.object({
        featureKey: z.enum(FEATURE_KEY_LIST),
        quantity: z.coerce.number().int().min(1).max(1000).nullable(),
        validityDays: z.coerce.number().int().min(1).max(3650).nullable(),
      }),
    )
    .min(1, "A product must grant something")
    .max(5),
  periodDays: z.coerce.number().int().min(1).max(366).nullable(),
});

/** Super Admin creates a product (pricing is a business decision, SRD 12 #2). */
export const createProductDefinition = {
  name: "payments.create-product",
  access: { kind: "permission", permission: "catalog:manage" },
  input: productSchema,
  handler: async (input, ctx) => {
    if (input.type === "subscription" && !input.periodDays) throw new AppError("VALIDATION_FAILED", "Subscriptions need a period.");
    const now = ctx.deps.clock.now();
    if (await ProductModel.exists({ sku: input.sku })) throw new AppError("VALIDATION_FAILED", "That code is already used.", [{ field: "sku", code: "duplicate", message: "That code is already used." }]);
    const [created] = await ProductModel.create([{ ...input, active: true, createdAt: now, updatedAt: now }]);
    await recordAudit({ actor: actorOf(ctx.user), action: "catalog.product_created", targetType: "product", targetId: created?._id ?? null, meta: ctx.meta, after: input });
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof productSchema, { id: string }>;

const setActiveSchema = z.object({ productId: z.uuid(), active: z.boolean() });

export const setProductActiveDefinition = {
  name: "payments.set-product-active",
  access: { kind: "permission", permission: "catalog:manage" },
  input: setActiveSchema,
  handler: async (input, ctx) => {
    const result = await ProductModel.updateOne({ _id: input.productId }, { $set: { active: input.active, updatedAt: ctx.deps.clock.now() } });
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "Product not found.");
    await recordAudit({ actor: actorOf(ctx.user), action: "catalog.product_active", targetType: "product", targetId: input.productId, meta: ctx.meta, after: { active: input.active } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof setActiveSchema, { ok: true }>;

const priceSchema = z.object({
  productId: z.uuid(),
  currency: z.enum(CURRENCIES),
  /** Whole or 2-decimal amount, e.g. "4500" or "29.99". */
  amount: z.string().trim().max(20),
});

/**
 * Sets a new price from now on. The old price ends now, so orders already
 * created keep the price they were made with and history stays intact.
 */
export const setPriceDefinition = {
  name: "payments.set-price",
  access: { kind: "permission", permission: "catalog:manage" },
  input: priceSchema,
  handler: async (input, ctx) => {
    const amountMinor = toMinor(input.amount);
    if (amountMinor === null) throw new AppError("VALIDATION_FAILED", "Enter an amount like 4500 or 29.99.", [{ field: "amount", code: "invalid_amount", message: "Enter an amount like 4500 or 29.99." }]);
    if (!(await ProductModel.exists({ _id: input.productId }))) throw new AppError("NOT_FOUND", "Product not found.");
    const now = ctx.deps.clock.now();
    await PriceModel.updateMany({ productId: input.productId, currency: input.currency, validTo: null }, { $set: { validTo: now } });
    await PriceModel.create([{ productId: input.productId, currency: input.currency, amountMinor, validFrom: now, validTo: null, createdAt: now }]);
    await recordAudit({ actor: actorOf(ctx.user), action: "catalog.price_set", targetType: "product", targetId: input.productId, meta: ctx.meta, after: { currency: input.currency, amountMinor } });
    return { amountMinor };
  },
} satisfies GuardDefinition<typeof priceSchema, { amountMinor: number }>;

const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/, "Use 3–30 letters, numbers or dashes"),
    kind: z.enum(["percent", "fixed"]),
    value: z.string().trim().max(20),
    currency: z.enum(CURRENCIES).nullable(),
    productIds: z.array(z.uuid()).max(50),
    minOrder: z.string().trim().max(20),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    maxUses: z.coerce.number().int().min(1).max(1_000_000).nullable(),
    maxUsesPerUser: z.coerce.number().int().min(1).max(1000).nullable(),
    firstPurchaseOnly: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "fixed" && !value.currency) ctx.addIssue({ code: "custom", path: ["currency"], message: "A fixed discount needs a currency" });
  });

/** PAY-04: create a coupon. Codes are case-insensitive (stored upper-case). */
export const createCouponDefinition = {
  name: "payments.create-coupon",
  access: { kind: "permission", permission: "catalog:manage" },
  input: couponSchema,
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    let value: number;
    if (input.kind === "percent") {
      value = Number(input.value);
      if (!Number.isInteger(value) || value < 1 || value > 100) throw new AppError("VALIDATION_FAILED", "Use a whole percentage from 1 to 100.", [{ field: "value", code: "invalid", message: "Use a whole percentage from 1 to 100." }]);
    } else {
      const minor = toMinor(input.value);
      if (minor === null || minor <= 0) throw new AppError("VALIDATION_FAILED", "Enter a discount amount.", [{ field: "value", code: "invalid", message: "Enter a discount amount." }]);
      value = minor;
    }
    const minOrderMinor = input.minOrder ? toMinor(input.minOrder) : 0;
    if (minOrderMinor === null) throw new AppError("VALIDATION_FAILED", "Enter a minimum order amount, or leave it empty.");
    if (await CouponModel.exists({ code: input.code })) throw new AppError("VALIDATION_FAILED", "That code already exists.", [{ field: "code", code: "duplicate", message: "That code already exists." }]);
    const [created] = await CouponModel.create([
      {
        code: input.code,
        kind: input.kind,
        value,
        currency: input.kind === "fixed" ? input.currency : null,
        productIds: input.productIds,
        minOrderMinor,
        startsAt: input.startsAt ? new Date(input.startsAt) : now,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        maxUses: input.maxUses,
        maxUsesPerUser: input.maxUsesPerUser,
        firstPurchaseOnly: input.firstPurchaseOnly,
        uses: 0,
        holds: 0,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await recordAudit({ actor: actorOf(ctx.user), action: "catalog.coupon_created", targetType: "coupon", targetId: created?._id ?? null, meta: ctx.meta, after: { code: input.code } });
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof couponSchema, { id: string }>;

const couponActiveSchema = z.object({ couponId: z.uuid(), active: z.boolean() });

export const setCouponActiveDefinition = {
  name: "payments.set-coupon-active",
  access: { kind: "permission", permission: "catalog:manage" },
  input: couponActiveSchema,
  handler: async (input, ctx) => {
    const result = await CouponModel.updateOne({ _id: input.couponId }, { $set: { active: input.active, updatedAt: ctx.deps.clock.now() } });
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "Coupon not found.");
    await recordAudit({ actor: actorOf(ctx.user), action: "catalog.coupon_active", targetType: "coupon", targetId: input.couponId, meta: ctx.meta, after: { active: input.active } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof couponActiveSchema, { ok: true }>;

export async function listCoupons(): Promise<
  { id: string; code: string; kind: "percent" | "fixed"; value: number; currency: string | null; uses: number; holds: number; maxUses: number | null; active: boolean; endsAt: string | null }[]
> {
  const coupons = await CouponModel.find({}).sort({ _id: -1 }).limit(200).lean();
  return coupons.map((coupon) => ({
    id: coupon._id,
    code: coupon.code,
    kind: coupon.kind,
    value: coupon.value,
    currency: coupon.currency,
    uses: coupon.uses,
    holds: coupon.holds,
    maxUses: coupon.maxUses,
    active: coupon.active,
    endsAt: coupon.endsAt?.toISOString() ?? null,
  }));
}
