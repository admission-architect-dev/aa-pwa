import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { AuditActor } from "@/lib/audit/audit-entry.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { RequestMeta } from "@/lib/http/request-meta";
import type { ServerDeps } from "@/lib/server-deps";

import type { Currency, OrderStatus } from "../constants/payment.constants";
import { formatMoney, toMinor } from "../money";
import { revokeForOrder } from "./entitlements";
import { contextHandlerFor } from "./fulfilment";
import { gatewayById } from "./gateways";
import { ensureInvoicePdf, issueCreditNote } from "./invoices";
import { OrderModel, type OrderRecord, RefundModel } from "./payment.model";

const REFUNDABLE: OrderStatus[] = ["paid", "partially_refunded"];

async function adminLimitMinor(currency: Currency): Promise<number> {
  const settings = await getSettings();
  const major = currency === "PKR" ? settings["payments.adminRefundLimitPkr"] : currency === "USD" ? settings["payments.adminRefundLimitUsd"] : settings["payments.adminRefundLimitGbp"];
  return major * 100;
}

export type RefundRequest = {
  orderId: string;
  amountMinor: number;
  reason: string;
  /** PAY-06: revoke what the order granted and run the context's refund handling (e.g. cancel future bookings). */
  revokeAccess: boolean;
  actor: AuditActor;
  /** Who is recorded as refunding: a staff id, or "system" for policy refunds (BOOK-04). */
  refundedBy: string;
  meta?: RequestMeta | null;
};

/**
 * Refunds an order through its gateway, then records it with a credit note in
 * one transaction. Used by staff refunds and by policy refunds (e.g. a session
 * cancelled more than 24 hours ahead). The gateway refund happens first; if it
 * fails nothing is recorded.
 */
export async function performRefund(request: RefundRequest, deps: Pick<ServerDeps, "env" | "clock" | "email">): Promise<void> {
  const order = await OrderModel.findById(request.orderId).lean();
  if (!order) throw new AppError("NOT_FOUND", "Order not found.");
  if (!REFUNDABLE.includes(order.status)) throw new AppError("INVALID_STATE", "Only paid orders can be refunded.");
  const refundable = order.totalMinor - order.refundedMinor;
  if (request.amountMinor <= 0 || request.amountMinor > refundable) {
    throw new AppError("VALIDATION_FAILED", `You can refund at most ${formatMoney(refundable, order.currency)}.`, [{ field: "amount", code: "too_much", message: "More than was paid." }]);
  }

  const gateway = order.gateway ? gatewayById(order.gateway, deps.env) : null;
  const gatewayRefund = gateway ? await gateway.refund({ orderId: order._id, gatewayRef: order.gatewaySessionRef, amountMinor: request.amountMinor, currency: order.currency }) : { refundRef: null };

  const now = deps.clock.now();
  const creditNoteId = await withTransaction(async (session) => {
    // Optimistic check: refundedMinor must still be what we read, so two refunds can't overlap.
    const refundedMinor = order.refundedMinor + request.amountMinor;
    const fresh = await OrderModel.findOneAndUpdate(
      { _id: order._id, status: op({ $in: REFUNDABLE }), refundedMinor: order.refundedMinor },
      { $set: { refundedMinor, status: refundedMinor >= order.totalMinor ? "refunded" : "partially_refunded", updatedAt: now } },
      { session, returnDocument: "after" },
    ).lean<OrderRecord>();
    if (!fresh) throw new AppError("INVALID_STATE", "This order changed while you were refunding it. Refresh and try again.");
    await RefundModel.create(
      [{ orderId: order._id, amountMinor: request.amountMinor, currency: order.currency, reason: request.reason, revokedAccess: request.revokeAccess, refundedBy: request.refundedBy, gatewayRef: gatewayRefund.refundRef, createdAt: now }],
      { session },
    );
    if (request.revokeAccess) {
      await revokeForOrder(order._id, now, session);
      await (await contextHandlerFor(order))?.onRefunded?.(fresh, now, session);
    }
    const noteId = await issueCreditNote(order, request.amountMinor, request.reason, now, session);
    await recordAudit(
      {
        actor: request.actor,
        action: "payment.refunded",
        targetType: "order",
        targetId: order._id,
        meta: request.meta ?? null,
        before: { status: order.status, refundedMinor: order.refundedMinor },
        after: { status: fresh.status, refundedMinor: fresh.refundedMinor, amountMinor: request.amountMinor, reason: request.reason, revokedAccess: request.revokeAccess },
      },
      session,
    );
    return noteId;
  });

  await ensureInvoicePdf(creditNoteId).catch(() => null);
  const result = await notify(order.payerId, "payment.refunded", { amount: formatMoney(request.amountMinor, order.currency), orderId: order._id }, deps);
  await sendQueuedEmails(result.deliveryIds, deps);
}

const refundSchema = z.object({
  orderId: z.uuid(),
  amount: z.string().trim().max(20),
  reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500),
  revokeAccess: z.boolean(),
});

/**
 * PAY-06: staff refunds, full or partial, with a reason. Admins can refund up
 * to the configured limit; above it needs a Super Admin (refund-unlimited).
 */
export const refundOrderDefinition = {
  name: "payments.refund",
  access: { kind: "permission", permission: "payment:refund" },
  input: refundSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const amountMinor = toMinor(input.amount);
    if (amountMinor === null || amountMinor <= 0) throw new AppError("VALIDATION_FAILED", "Enter the amount to refund.", [{ field: "amount", code: "invalid_amount", message: "Enter the amount to refund." }]);
    const order = await OrderModel.findById(input.orderId, { currency: 1 }).lean();
    if (!order) throw new AppError("NOT_FOUND", "Order not found.");
    if (!user.permissions.has("payment:refund-unlimited") && amountMinor > (await adminLimitMinor(order.currency))) {
      throw new AppError("FORBIDDEN", "This refund is above your limit. Ask a Super Admin to approve it.");
    }
    await performRefund(
      { orderId: input.orderId, amountMinor, reason: input.reason, revokeAccess: input.revokeAccess, actor: actorOf(user), refundedBy: user.id, meta: ctx.meta },
      ctx.deps,
    );
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof refundSchema, { ok: true }>;
