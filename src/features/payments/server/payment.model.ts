import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  CURRENCIES,
  type Currency,
  FEATURE_KEY_LIST,
  type FeatureKey,
  GATEWAY_IDS,
  type GatewayId,
  ORDER_STATUSES,
  type OrderStatus,
  PRODUCT_TYPE_LIST,
  type ProductType,
} from "../constants/payment.constants";

/** What a product grants when paid (PAY-05). quantity null = unlimited; validityDays null = no expiry. */
export type ProductGrant = { featureKey: FeatureKey; quantity: number | null; validityDays: number | null };

export type ProductRecord = {
  _id: string;
  sku: string;
  name: string;
  description: string;
  type: ProductType;
  grants: ProductGrant[];
  /** Subscriptions: days per period. */
  periodDays: number | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const grantSchema = new Schema<ProductGrant>(
  {
    featureKey: { type: String, required: true, enum: FEATURE_KEY_LIST },
    quantity: { type: Number, default: null },
    validityDays: { type: Number, default: null },
  },
  { _id: false },
);

const productSchema = new Schema<ProductRecord>(
  {
    _id: ID_FIELD,
    sku: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    type: { type: String, required: true, enum: PRODUCT_TYPE_LIST },
    grants: { type: [grantSchema], default: [] },
    periodDays: { type: Number, default: null },
    active: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "products", versionKey: false, strict: true },
);
productSchema.index({ sku: 1 }, { unique: true });
productSchema.index({ active: 1, type: 1 });

export const ProductModel = defineModel<ProductRecord>("Product", productSchema);

/** PAY-01: prices live only on the server, per currency, with a validity window. */
export type PriceRecord = {
  _id: string;
  productId: string;
  currency: Currency;
  amountMinor: number;
  validFrom: Date;
  validTo: Date | null;
  createdAt: Date;
};

const priceSchema = new Schema<PriceRecord>(
  {
    _id: ID_FIELD,
    productId: { type: String, required: true },
    currency: { type: String, required: true, enum: CURRENCIES },
    amountMinor: { type: Number, required: true, min: 0 },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "prices", versionKey: false, strict: true },
);
priceSchema.index({ productId: 1, currency: 1, validFrom: -1 });

export const PriceModel = defineModel<PriceRecord>("Price", priceSchema);

/** PAY-04 coupon. `uses` counts paid orders; `holds` counts orders waiting for payment. */
export type CouponRecord = {
  _id: string;
  code: string;
  kind: "percent" | "fixed";
  /** Percent 1–100, or an amount in minor units of `currency`. */
  value: number;
  currency: Currency | null;
  productIds: string[];
  minOrderMinor: number;
  startsAt: Date;
  endsAt: Date | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  firstPurchaseOnly: boolean;
  uses: number;
  holds: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const couponSchema = new Schema<CouponRecord>(
  {
    _id: ID_FIELD,
    code: { type: String, required: true },
    kind: { type: String, required: true, enum: ["percent", "fixed"] },
    value: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: [...CURRENCIES, null], default: null },
    productIds: { type: [String], default: [] },
    minOrderMinor: { type: Number, default: 0 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    maxUses: { type: Number, default: null },
    maxUsesPerUser: { type: Number, default: null },
    firstPurchaseOnly: { type: Boolean, default: false },
    uses: { type: Number, required: true, default: 0 },
    holds: { type: Number, required: true, default: 0 },
    active: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "coupons", versionKey: false, strict: true },
);
couponSchema.index({ code: 1 }, { unique: true });

export const CouponModel = defineModel<CouponRecord>("Coupon", couponSchema);

/**
 * B18 / QA #7: one small record per payer, written inside every checkout that uses a
 * per-person or first-purchase code. Two checkouts by the same payer at once both write
 * it, so the database lets only one commit; the other retries and sees the first order.
 * Removed a day after the last write (TTL), so it holds nothing long-term.
 */
export type CouponPayerLockRecord = { _id: string; expiresAt: Date };

const couponPayerLockSchema = new Schema<CouponPayerLockRecord>(
  {
    _id: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "couponPayerLocks", versionKey: false, strict: true },
);
couponPayerLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CouponPayerLockModel = defineModel<CouponPayerLockRecord>("CouponPayerLock", couponPayerLockSchema);

/** What the order is for beyond the product itself, e.g. a held booking slot. */
export type OrderContext = { kind: "booking"; bookingId: string } | { kind: "service_request"; requestId: string } | { kind: "internship"; applicationId: string } | null;

export type OrderRecord = {
  _id: string;
  payerId: string;
  /** PAY-09: who gets the entitlement (a linked child when a parent pays). */
  beneficiaryId: string;
  productId: string;
  productName: string;
  productType: ProductType;
  currency: Currency;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  couponId: string | null;
  couponCode: string | null;
  status: OrderStatus;
  gateway: GatewayId | null;
  gatewaySessionRef: string | null;
  idempotencyKey: string;
  context: OrderContext;
  refundedMinor: number;
  paidAt: Date | null;
  /** App clock: unpaid orders are cancelled after this. */
  expiresAt: Date;
  flaggedReason: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const orderSchema = new Schema<OrderRecord>(
  {
    _id: ID_FIELD,
    payerId: { type: String, required: true },
    beneficiaryId: { type: String, required: true },
    productId: { type: String, required: true },
    productName: { type: String, required: true },
    productType: { type: String, required: true, enum: PRODUCT_TYPE_LIST },
    currency: { type: String, required: true, enum: CURRENCIES },
    subtotalMinor: { type: Number, required: true },
    discountMinor: { type: Number, required: true },
    totalMinor: { type: Number, required: true },
    couponId: { type: String, default: null },
    couponCode: { type: String, default: null },
    status: { type: String, required: true, enum: ORDER_STATUSES },
    gateway: { type: String, enum: [...GATEWAY_IDS, null], default: null },
    gatewaySessionRef: { type: String, default: null },
    idempotencyKey: { type: String, required: true },
    context: { type: Schema.Types.Mixed, default: null },
    refundedMinor: { type: Number, required: true, default: 0 },
    paidAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    flaggedReason: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "orders", versionKey: false, strict: true },
);
orderSchema.index({ payerId: 1, idempotencyKey: 1 }, { unique: true });
orderSchema.index({ payerId: 1, _id: -1 });
orderSchema.index({ beneficiaryId: 1, _id: -1 });
orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ status: 1, _id: -1 });

export const OrderModel = defineModel<OrderRecord>("Order", orderSchema);

/** PAY-02: every gateway event once. _id = "<gateway>:<event id>" (unique by construction). */
export type PaymentEventRecord = {
  _id: string;
  orderId: string | null;
  type: string;
  amountMinor: number | null;
  currency: string | null;
  outcome: string;
  receivedAt: Date;
};

const paymentEventSchema = new Schema<PaymentEventRecord>(
  {
    _id: { type: String, required: true },
    orderId: { type: String, default: null },
    type: { type: String, required: true },
    amountMinor: { type: Number, default: null },
    currency: { type: String, default: null },
    outcome: { type: String, required: true },
    receivedAt: { type: Date, required: true },
  },
  { collection: "paymentEvents", versionKey: false, strict: true },
);
paymentEventSchema.index({ orderId: 1 });

export const PaymentEventModel = defineModel<PaymentEventRecord>("PaymentEvent", paymentEventSchema);

/** PAY-05 entitlement: what a user may use, from which order, until when. */
export type EntitlementRecord = {
  _id: string;
  userId: string;
  featureKey: FeatureKey;
  /** null = unlimited. */
  quantity: number | null;
  used: number;
  /** Optional narrower target, e.g. a programme or service request id. */
  scope: string | null;
  startsAt: Date;
  expiresAt: Date | null;
  sourceOrderId: string | null;
  revokedAt: Date | null;
  /** PAY-08: renewal reminder sent (once). */
  reminderSentAt: Date | null;
  createdAt: Date;
};

const entitlementSchema = new Schema<EntitlementRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    featureKey: { type: String, required: true, enum: FEATURE_KEY_LIST },
    quantity: { type: Number, default: null },
    used: { type: Number, required: true, default: 0 },
    scope: { type: String, default: null },
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, default: null },
    sourceOrderId: { type: String, default: null },
    revokedAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "entitlements", versionKey: false, strict: true },
);
entitlementSchema.index({ userId: 1, featureKey: 1, expiresAt: 1 });
entitlementSchema.index({ sourceOrderId: 1 });

export const EntitlementModel = defineModel<EntitlementRecord>("Entitlement", entitlementSchema);

/** PAY-07: issued invoices and credit notes. Never edited after issue (only the PDF is attached once). */
export type InvoiceLine = { description: string; amountMinor: number };

export type InvoiceRecord = {
  _id: string;
  number: string;
  kind: "invoice" | "credit_note";
  orderId: string;
  /** For credit notes: the invoice it corrects. */
  correctsInvoiceId: string | null;
  sellerName: string;
  sellerTaxId: string | null;
  buyerId: string;
  buyerName: string;
  buyerEmail: string | null;
  currency: Currency;
  lines: InvoiceLine[];
  totalMinor: number;
  issuedAt: Date;
  pdfFileId: string | null;
};

const invoiceSchema = new Schema<InvoiceRecord>(
  {
    _id: ID_FIELD,
    number: { type: String, required: true },
    kind: { type: String, required: true, enum: ["invoice", "credit_note"] },
    orderId: { type: String, required: true },
    correctsInvoiceId: { type: String, default: null },
    sellerName: { type: String, required: true },
    sellerTaxId: { type: String, default: null },
    buyerId: { type: String, required: true },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, default: null },
    currency: { type: String, required: true, enum: CURRENCIES },
    lines: { type: [new Schema<InvoiceLine>({ description: String, amountMinor: Number }, { _id: false })], default: [] },
    totalMinor: { type: Number, required: true },
    issuedAt: { type: Date, required: true },
    pdfFileId: { type: String, default: null },
  },
  { collection: "invoices", versionKey: false, strict: true },
);
invoiceSchema.index({ number: 1 }, { unique: true });
invoiceSchema.index({ orderId: 1, kind: 1 });
invoiceSchema.index({ buyerId: 1, issuedAt: -1 });

export const InvoiceModel = defineModel<InvoiceRecord>("Invoice", invoiceSchema);

/** Gapless counters (invoice numbers), incremented inside the issuing transaction. */
export type CounterRecord = { _id: string; seq: number };

const counterSchema = new Schema<CounterRecord>(
  { _id: { type: String, required: true }, seq: { type: Number, required: true, default: 0 } },
  { collection: "counters", versionKey: false, strict: true },
);

export const CounterModel = defineModel<CounterRecord>("Counter", counterSchema);

/** PAY-06 refund. */
export type RefundRecord = {
  _id: string;
  orderId: string;
  amountMinor: number;
  currency: Currency;
  reason: string;
  revokedAccess: boolean;
  refundedBy: string;
  gatewayRef: string | null;
  createdAt: Date;
};

const refundSchema = new Schema<RefundRecord>(
  {
    _id: ID_FIELD,
    orderId: { type: String, required: true },
    amountMinor: { type: Number, required: true },
    currency: { type: String, required: true, enum: CURRENCIES },
    reason: { type: String, required: true },
    revokedAccess: { type: Boolean, required: true },
    refundedBy: { type: String, required: true },
    gatewayRef: { type: String, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "refunds", versionKey: false, strict: true },
);
refundSchema.index({ orderId: 1 });

export const RefundModel = defineModel<RefundRecord>("Refund", refundSchema);
