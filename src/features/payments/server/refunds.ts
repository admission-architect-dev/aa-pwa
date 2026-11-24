import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";

import type { Currency, OrderStatus } from "../constants/payment.constants";
import { formatMoney, toMinor } from "../money";
import { revokeForOrder } from "./entitlements";
import { contextHandlerFor } from "./fulfilment";
import { gatewayById } from "./gateways";
import { ensureInvoicePdf, issueCreditNote } from "./invoices";
import { OrderModel, RefundModel } from "./payment.model";

const REFUNDABLE: OrderStatus[] = ["paid", "partially_refunded"];

async function adminLimitMinor(currency: Currency): Promise<number> {
  const settings = await getSettings();
  const major = currency === "PKR" ? settings["payments.adminRefundLimitPkr"] : currency === "USD" ? settings["payments.adminRefundLimitUsd"] : settings["payments.adminRefundLimitGbp"];
  return major * 100;
}

const refundSchema = z.object({
  orderId: z.uuid(),
  amount: z.string().trim().max(20),
  reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500),
  /** PAY-06: revoke what the order granted and cancel future bookings. */
  revokeAccess: z.boolean(),
});

/**
 * PAY-06: refunds, full or partial, with a reason. Admins can refund up to the
 * configured limit; above it needs a Super Admin (refund-unlimited). The gateway
 * refund happens first; only if it succeeds do we record it.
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
    const order = await OrderModel.findById(input.orderId).lean();
    if (!order) throw new AppError("NOT_FOUND", "Order not found.");
    if (!["paid", "partially_refunded"].includes(order.status)) throw new AppError("INVALID_STATE", "Only paid orders can be refunded.");
    const refundable = order.totalMinor - order.refundedMinor;
    if (amountMinor > refundable) throw new AppError("VALIDATION_FAILED", `You can refund at most ${formatMoney(refundable, order.currency)}.`, [{ field: "amount", code: "too_much", message: "More than was paid." }]);
    if (!user.permissions.has("payment:refund-unlimited") && amountMinor > (await adminLimitMinor(order.currency))) {
      throw new AppError("FORBIDDEN", "This refund is above your limit. Ask a Super Admin to approve it.");
    }

    const gateway = order.gateway ? gatewayById(order.gateway, ctx.deps.env) : null;
    const gatewayRefund = gateway ? await gateway.refund({ orderId: order._id, gatewayRef: order.gatewaySessionRef, amountMinor, currency: order.currency }) : { refundRef: null };

    const now = ctx.deps.clock.now();
    const creditNoteId = await withTransaction(async (session) => {
      // Optimistic check: refundedMinor must still be what we read, so two refunds can't overlap.
      const refundedMinor = order.refundedMinor + amountMinor;
      const fresh = await OrderModel.findOneAndUpdate(
        { _id: order._id, status: op({ $in: REFUNDABLE }), refundedMinor: order.refundedMinor },
        { $set: { refundedMinor, status: refundedMinor >= order.totalMinor ? "refunded" : "partially_refunded", updatedAt: now } },
        { session, returnDocument: "after" },
      ).lean();
      if (!fresh) throw new AppError("INVALID_STATE", "This order changed while you were refunding it. Refresh and try again.");
      await RefundModel.create(
        [{ orderId: order._id, amountMinor, currency: order.currency, reason: input.reason, revokedAccess: input.revokeAccess, refundedBy: user.id, gatewayRef: gatewayRefund.refundRef, createdAt: now }],
        { session },
      );
      if (input.revokeAccess) {
        await revokeForOrder(order._id, now, session);
        await contextHandlerFor(order)?.onRefunded?.(fresh, now, session);
      }
      const noteId = await issueCreditNote(order, amountMinor, input.reason, now, session);
      await recordAudit(
        {
          actor: actorOf(user),
          action: "payment.refunded",
          targetType: "order",
          targetId: order._id,
          meta: ctx.meta,
          before: { status: order.status, refundedMinor: order.refundedMinor },
          after: { status: fresh.status, refundedMinor: fresh.refundedMinor, amountMinor, reason: input.reason, revokedAccess: input.revokeAccess },
        },
        session,
      );
      return noteId;
    });

    await ensureInvoicePdf(creditNoteId).catch(() => null);
    const deps = ctx.deps;
    ctx.defer(async () => {
      const result = await notify(order.payerId, "payment.refunded", { amount: formatMoney(amountMinor, order.currency), orderId: order._id }, deps);
      await sendQueuedEmails(result.deliveryIds, deps);
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof refundSchema, { ok: true }>;
