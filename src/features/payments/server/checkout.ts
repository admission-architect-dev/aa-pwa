import "server-only";

import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";

import { getSetting, getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { CURRENCIES, type Currency, ORDER_EXPIRY_MINUTES, type OrderStatus } from "../constants/payment.constants";
import { activePrice } from "./catalog";
import { grantFromProduct } from "./entitlements";
import { contextHandlerFor } from "./fulfilment";
import { gatewayForCurrency } from "./gateways";
import { issueInvoice } from "./invoices";
import { CouponModel, CouponPayerLockModel, type CouponRecord, OrderModel, type OrderContext, type OrderRecord, ProductModel, type ProductRecord } from "./payment.model";

type CheckoutDeps = Pick<ServerDeps, "env" | "clock">;

const PAID_STATUSES: OrderStatus[] = ["paid", "partially_refunded", "refunded"];
const HELD_STATUSES: OrderStatus[] = [...PAID_STATUSES, "pending"];

function couponError(message: string): AppError {
  return new AppError("VALIDATION_FAILED", message, [{ field: "couponCode", code: "invalid_coupon", message }]);
}

/** PAY-04: checks a code for this product and payer; returns the discount in minor units. */
async function evaluateCoupon(code: string, product: ProductRecord, currency: Currency, subtotalMinor: number, payerId: string, now: Date): Promise<{ coupon: CouponRecord; discountMinor: number }> {
  const coupon = await CouponModel.findOne({ code: code.trim().toUpperCase() }).lean();
  if (!coupon || !coupon.active) throw couponError("This code isn't valid.");
  if (coupon.startsAt.getTime() > now.getTime() || (coupon.endsAt && coupon.endsAt.getTime() <= now.getTime())) throw couponError("This code has expired.");
  if (coupon.productIds.length > 0 && !coupon.productIds.includes(product._id)) throw couponError("This code can't be used for this item.");
  if (subtotalMinor < coupon.minOrderMinor) throw couponError("Your order is below this code's minimum.");
  if (coupon.kind === "fixed" && coupon.currency !== currency) throw couponError(`This code only works for payments in ${coupon.currency}.`);
  await assertPayerMayUse(coupon, payerId);
  const discountMinor = coupon.kind === "percent" ? Math.round((subtotalMinor * coupon.value) / 100) : Math.min(coupon.value, subtotalMinor);
  return { coupon, discountMinor };
}

/**
 * PAY-04 per-person rules: first purchase only, and at most `maxUsesPerUser` orders.
 * Inside a checkout transaction pass `tx`: the payer's lock record is written first, so
 * two checkouts by the same payer at the same moment can't both pass (B18 / QA #7).
 */
async function assertPayerMayUse(coupon: CouponRecord, payerId: string, tx?: { session: ClientSession; now: Date }): Promise<void> {
  if (!coupon.firstPurchaseOnly && coupon.maxUsesPerUser === null) return;
  const session = tx?.session ?? null;
  if (tx) {
    await CouponPayerLockModel.updateOne({ _id: `payer:${payerId}` }, { $set: { expiresAt: new Date(tx.now.getTime() + DAY_MS) } }, { upsert: true, session: tx.session });
  }
  if (coupon.firstPurchaseOnly && (await OrderModel.exists({ payerId, status: op({ $in: PAID_STATUSES }) }).session(session))) {
    throw couponError("This code is for your first purchase only.");
  }
  if (coupon.maxUsesPerUser !== null) {
    const mine = await OrderModel.countDocuments({ payerId, couponId: coupon._id, status: op({ $in: HELD_STATUSES }) }).session(session);
    if (mine >= coupon.maxUsesPerUser) throw couponError("You've already used this code.");
  }
}

/**
 * Marks an order paid and fulfils it in the caller's transaction (SRD 4.5 step 5):
 * coupon use counted, entitlements granted to the beneficiary, the order's
 * context handled (e.g. booking confirmed), and the invoice issued.
 */
export async function fulfilOrder(order: OrderRecord, now: Date, session: ClientSession): Promise<void> {
  const product = await ProductModel.findById(order.productId).session(session).lean();
  if (!product) throw new Error(`Product ${order.productId} missing for order ${order._id}`);
  await OrderModel.updateOne({ _id: order._id }, { $set: { status: "paid", paidAt: now, flaggedReason: null, updatedAt: now } }, { session });
  if (order.couponId) {
    // The hold becomes a use: counted only on paid orders (PAY-04).
    await CouponModel.updateOne({ _id: order.couponId }, { $inc: { uses: 1, holds: -1 }, $set: { updatedAt: now } }, { session });
  }
  const grace = product.type === "subscription" ? await getSetting("payments.subscriptionGraceDays") : 0;
  const grants = product.grants.map((grant) =>
    product.type === "subscription" && product.periodDays ? { ...grant, validityDays: product.periodDays + grace } : grant,
  );
  const scope = order.context?.kind === "internship" ? order.context.applicationId : order.context?.kind === "service_request" ? order.context.requestId : null;
  await grantFromProduct(order.beneficiaryId, grants, order._id, now, session, { scope, extendExisting: product.type === "subscription" });
  await (await contextHandlerFor(order))?.onPaid?.({ ...order, status: "paid", paidAt: now }, now, session);
  await issueInvoice({ ...order, status: "paid", paidAt: now }, now, session);
}

/** Releases what an unpaid order held: its coupon hold and its context (e.g. a booking slot). */
export async function cancelUnpaidOrder(order: OrderRecord, status: "failed" | "cancelled", now: Date, session: ClientSession): Promise<boolean> {
  const updated = await OrderModel.updateOne({ _id: order._id, status: "pending" }, { $set: { status, updatedAt: now } }, { session });
  if (updated.modifiedCount === 0) return false;
  if (order.couponId) await CouponModel.updateOne({ _id: order.couponId, holds: op({ $gt: 0 }) }, { $inc: { holds: -1 } }, { session });
  await (await contextHandlerFor(order))?.onCancelled?.(order, now, session);
  return true;
}

export type CreateOrderInput = {
  payerId: string;
  beneficiaryId: string;
  productId: string;
  currency: Currency | null;
  couponCode: string | null;
  idempotencyKey: string;
  context: OrderContext;
  /** Booking holds use a shorter time (SRD 7: 10 minutes). */
  expiresInMinutes?: number;
  /**
   * A price our own server set elsewhere (a staff quote, SVC-02), never from the
   * client. Replaces the product price lookup; the product still decides what is granted.
   */
  priceOverride?: { amountMinor: number; currency: Currency; label: string };
};

export type CheckoutResult = { orderId: string; status: OrderRecord["status"]; redirectUrl: string | null };

/**
 * SRD 4.5 checkout steps 1–3: the server finds the price (PAY-01), checks and
 * holds the coupon (PAY-04), creates the pending order and the gateway session.
 * The same idempotency key returns the same order. Pass `session` to create the
 * order inside the caller's transaction (e.g. with a booking hold).
 */
export async function createOrder(input: CreateOrderInput, deps: CheckoutDeps, session?: ClientSession): Promise<CheckoutResult> {
  const existing = await OrderModel.findOne({ payerId: input.payerId, idempotencyKey: input.idempotencyKey }).session(session ?? null).lean();
  if (existing) return { orderId: existing._id, status: existing.status, redirectUrl: existing.status === "pending" && existing.gateway ? `/payments/${existing.gateway}/${existing._id}` : null };

  const now = deps.clock.now();
  const product = await ProductModel.findOne({ _id: input.productId, active: true }).session(session ?? null).lean();
  if (!product) throw new AppError("NOT_FOUND", "This item isn't available.");

  const allowed = (await getSettings())["payments.currencies"];
  const order = input.currency ? [input.currency, ...allowed.filter((c) => c !== input.currency)] : allowed;
  let price: { amountMinor: number; currency: Currency } | null = input.priceOverride ?? null;
  for (const currency of order) {
    if (price) break;
    if (!allowed.includes(currency)) continue;
    price = await activePrice(product._id, currency, now);
  }
  if (!price) throw new AppError("NOT_FOUND", "This item has no price yet.");

  let discountMinor = 0;
  let coupon: CouponRecord | null = null;
  if (input.couponCode) ({ coupon, discountMinor } = await evaluateCoupon(input.couponCode, product, price.currency, price.amountMinor, input.payerId, now));
  const totalMinor = price.amountMinor - discountMinor;

  const gateway = totalMinor > 0 ? gatewayForCurrency(price.currency, deps.env) : null;
  if (totalMinor > 0 && !gateway) throw new AppError("DEPENDENCY_UNAVAILABLE", "Online payment isn't available yet. Please contact us to pay.");

  const run = async (tx: ClientSession): Promise<OrderRecord> => {
    if (coupon) {
      // One atomic conditional update: uses + holds must stay below the limit (PAY-04).
      const held = await CouponModel.updateOne(
        {
          _id: coupon._id,
          active: true,
          $or: [{ maxUses: null }, { $expr: op({ $lt: [{ $add: ["$uses", "$holds"] }, "$maxUses"] }) }],
        },
        { $inc: { holds: 1 } },
        { session: tx },
      );
      if (held.modifiedCount === 0) throw couponError("This code has been used up.");
      // Checked again inside the transaction, after taking the payer's lock (B18 / QA #7).
      await assertPayerMayUse(coupon, input.payerId, { session: tx, now });
    }
    const [created] = await OrderModel.create(
      [
        {
          payerId: input.payerId,
          beneficiaryId: input.beneficiaryId,
          productId: product._id,
          productName: input.priceOverride?.label ?? product.name,
          productType: product.type,
          currency: price.currency,
          subtotalMinor: price.amountMinor,
          discountMinor,
          totalMinor,
          couponId: coupon?._id ?? null,
          couponCode: coupon?.code ?? null,
          status: "pending",
          gateway: gateway?.id ?? null,
          gatewaySessionRef: null,
          idempotencyKey: input.idempotencyKey,
          context: input.context,
          refundedMinor: 0,
          paidAt: null,
          expiresAt: new Date(now.getTime() + (input.expiresInMinutes ?? ORDER_EXPIRY_MINUTES) * MINUTE_MS),
          flaggedReason: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session: tx },
    );
    if (!created) throw new Error("Order not created");
    const record = created.toObject();
    // Nothing to pay (100% coupon): fulfil straight away, no gateway.
    if (totalMinor === 0) await fulfilOrder(record, now, tx);
    return record;
  };

  let created: OrderRecord;
  try {
    created = session ? await run(session) : await withTransaction(run);
  } catch (error) {
    // Two requests with the same idempotency key at once: return the one that won.
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const winner = await OrderModel.findOne({ payerId: input.payerId, idempotencyKey: input.idempotencyKey }).lean();
      if (winner) return { orderId: winner._id, status: winner.status, redirectUrl: winner.status === "pending" && winner.gateway ? `/payments/${winner.gateway}/${winner._id}` : null };
    }
    throw error;
  }
  if (totalMinor === 0) return { orderId: created._id, status: "paid", redirectUrl: null };

  const gatewaySession = await gateway!.createSession({ orderId: created._id, amountMinor: totalMinor, currency: price.currency, appUrl: deps.env.appUrl });
  await OrderModel.updateOne({ _id: created._id }, { $set: { gatewaySessionRef: gatewaySession.sessionRef } });
  return { orderId: created._id, status: "pending", redirectUrl: gatewaySession.redirectUrl };
}

/** PAY-09: a parent may pay for a child only with an accepted guardian link. */
export async function assertCanPayFor(payerId: string, beneficiaryId: string): Promise<void> {
  if (payerId === beneficiaryId) return;
  const link = await GuardianLinkModel.exists({ guardianId: payerId, studentId: beneficiaryId, status: "accepted" });
  if (!link) throw new AppError("NOT_FOUND", "You can only pay for a student linked to your account.");
}

const checkoutSchema = z.object({
  productId: z.uuid(),
  currency: z.enum(CURRENCIES).optional(),
  couponCode: z.string().trim().max(30).optional(),
  beneficiaryId: z.string().trim().min(1).max(64).optional(),
  idempotencyKey: z.uuid(),
  // PAY-01: a client-sent price or amount is accepted and ignored; the server decides.
  price: z.unknown().optional(),
  amount: z.unknown().optional(),
});

/** POST checkout (SRD 4.5 step 1) for a product bought on its own. */
export const startCheckoutDefinition = {
  name: "payments.checkout",
  access: { kind: "authenticated" },
  input: checkoutSchema,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    await assertGuardianConsent(user, ctx.deps);
    const beneficiaryId = input.beneficiaryId ?? user.id;
    await assertCanPayFor(user.id, beneficiaryId);
    const product = await ProductModel.findById(input.productId, { type: 1 }).lean();
    if (product && ["session", "service", "internship"].includes(product.type)) {
      throw new AppError("VALIDATION_FAILED", "Book this from its own page so we can hold your place.");
    }
    const result = await createOrder(
      {
        payerId: user.id,
        beneficiaryId,
        productId: input.productId,
        currency: input.currency ?? null,
        couponCode: input.couponCode || null,
        idempotencyKey: input.idempotencyKey,
        context: null,
      },
      ctx.deps,
    );
    await recordAudit({ actor: actorOf(user), action: "payment.checkout_started", targetType: "order", targetId: result.orderId, meta: ctx.meta });
    return result;
  },
} satisfies GuardDefinition<typeof checkoutSchema, CheckoutResult>;
