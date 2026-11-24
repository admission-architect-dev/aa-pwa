import "server-only";

import mongoose from "mongoose";
import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";

import { formatMoney } from "../money";
import { cancelUnpaidOrder, fulfilOrder } from "./checkout";
import { type GatewayEvent, gatewayById, sandboxAllowed, sandboxWebhook } from "./gateways";
import { ensureInvoicePdf } from "./invoices";
import { InvoiceModel, OrderModel, PaymentEventModel } from "./payment.model";

type WebhookDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const ALERT_ROLES: Role[] = ["admin", "super_admin"];

export type EventOutcome = "paid" | "already_paid" | "flagged" | "failed" | "ignored" | "unknown_order" | "duplicate";

/**
 * PAY-02: applies one verified gateway event. The event id is stored with a
 * unique key in the same transaction, so a replay is a no-op. Amount and
 * currency must equal the order; otherwise the order is flagged and nothing is
 * granted. The order's state decides what an out-of-order event may do.
 */
export async function applyGatewayEvent(gatewayId: string, event: GatewayEvent, deps: WebhookDeps): Promise<EventOutcome> {
  let outcome: EventOutcome = "ignored";
  try {
    outcome = await withTransaction(async (session) => {
      const now = deps.clock.now();
      const order = await OrderModel.findById(event.orderId).session(session).lean();
      let result: EventOutcome;
      if (!order) result = "unknown_order";
      else if (event.type === "payment.succeeded") {
        if (["paid", "partially_refunded", "refunded"].includes(order.status)) result = "already_paid";
        else if (event.amountMinor !== order.totalMinor || event.currency !== order.currency) {
          await OrderModel.updateOne(
            { _id: order._id },
            { $set: { status: "flagged", flaggedReason: `Paid ${event.amountMinor} ${event.currency}, expected ${order.totalMinor} ${order.currency}`, updatedAt: now } },
            { session },
          );
          result = "flagged";
        } else {
          await fulfilOrder(order, now, session);
          result = "paid";
        }
      } else {
        // A failure after success (out of order) changes nothing.
        result = order.status === "pending" && (await cancelUnpaidOrder(order, "failed", now, session)) ? "failed" : "ignored";
      }
      await PaymentEventModel.create(
        [{ _id: `${gatewayId}:${event.eventId}`, orderId: order?._id ?? null, type: event.type, amountMinor: event.amountMinor, currency: event.currency, outcome: result, receivedAt: now }],
        { session },
      );
      return result;
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) return "duplicate";
    throw error;
  }

  if (outcome === "paid" || outcome === "flagged") await afterEvent(event.orderId, outcome, deps);
  return outcome;
}

/** Receipt, invoice PDF and alerts, after the transaction commits. */
async function afterEvent(orderId: string, outcome: "paid" | "flagged", deps: WebhookDeps): Promise<void> {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) return;
  await recordAudit({ actor: { type: "system", job: "payments.webhook" }, action: outcome === "paid" ? "payment.paid" : "payment.flagged", targetType: "order", targetId: orderId, after: { status: order.status, totalMinor: order.totalMinor, currency: order.currency } });
  const queued: string[] = [];
  if (outcome === "paid") {
    const invoice = await InvoiceModel.findOne({ orderId, kind: "invoice" }, { _id: 1 }).lean();
    if (invoice) await ensureInvoicePdf(invoice._id).catch(() => null);
    const data = { productName: order.productName, amount: formatMoney(order.totalMinor, order.currency), orderId };
    for (const userId of new Set([order.payerId, order.beneficiaryId])) queued.push(...(await notify(userId, "payment.succeeded", data, deps)).deliveryIds);
  } else {
    const admins = await UserModel.find({ role: op({ $in: ALERT_ROLES }), status: "active" }, { _id: 1 }).lean();
    for (const admin of admins) queued.push(...(await notify(admin._id, "payment.flagged", { orderId }, deps)).deliveryIds);
  }
  await sendQueuedEmails(queued, deps);
}

/**
 * The webhook endpoint's logic: verify the signature on the raw body first
 * (unsigned or wrong signature: 401), then apply the event.
 */
export async function handleWebhook(gatewayId: string, rawBody: string, headers: Headers, deps: WebhookDeps): Promise<{ outcome: EventOutcome }> {
  const gateway = gatewayById(gatewayId, deps.env);
  if (!gateway) throw new AppError("NOT_FOUND", "Unknown payment gateway.");
  const event = gateway.verifyWebhook(rawBody, headers);
  if (!event) throw new AppError("UNAUTHENTICATED", "Invalid signature.");
  return { outcome: await applyGatewayEvent(gateway.id, event, deps) };
}

const rawSchema = z.object({ rawBody: z.string().max(1024 * 1024) });

/** POST /api/v1/payments/webhooks/sandbox. Public: the signature is the access check. */
export const sandboxWebhookDefinition = {
  name: "payments.webhook.sandbox",
  access: { kind: "public" },
  input: rawSchema,
  rateLimit: { limit: 600, windowMs: 60_000 },
  handler: async (input, ctx) => handleWebhook("sandbox", input.rawBody, ctx.headers, ctx.deps),
} satisfies GuardDefinition<typeof rawSchema, { outcome: EventOutcome }>;

const sandboxPaySchema = z.object({ orderId: z.uuid(), outcome: z.enum(["succeeded", "failed"]) });

/**
 * The sandbox "hosted payment page": the payer presses Pay or Fail, and we send
 * ourselves the same signed webhook a real gateway would. Never in production.
 */
export const sandboxPayDefinition = {
  name: "payments.sandbox-pay",
  access: { kind: "authenticated" },
  input: sandboxPaySchema,
  rateLimit: { limit: 30, windowMs: 60 * 60_000 },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!sandboxAllowed(ctx.deps.env)) throw new AppError("NOT_FOUND", "Not available.");
    const order = await OrderModel.findOne({ _id: input.orderId, payerId: user.id, gateway: "sandbox" }).lean();
    if (!order) throw new AppError("NOT_FOUND", "Order not found.");
    const { rawBody, headers } = sandboxWebhook(
      { type: input.outcome === "succeeded" ? "payment.succeeded" : "payment.failed", orderId: order._id, amountMinor: order.totalMinor, currency: order.currency },
      ctx.deps.env,
    );
    return handleWebhook("sandbox", rawBody, headers, ctx.deps);
  },
} satisfies GuardDefinition<typeof sandboxPaySchema, { outcome: EventOutcome }>;
