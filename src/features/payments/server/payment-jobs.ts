import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { op, withTransaction } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import { cancelUnpaidOrder } from "./checkout";
import { ensureInvoicePdf } from "./invoices";
import { EntitlementModel, InvoiceModel, OrderModel, ProductModel } from "./payment.model";

type JobDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const REMINDER_DAYS = 3;

/**
 * Payments job (every 15 minutes):
 * - cancels unpaid orders past their expiry, releasing coupon holds and booking slots;
 * - attaches any missing invoice PDFs;
 * - reminds subscribers whose access ends within 3 days (PAY-08), once per entitlement.
 * Reconciliation against gateway settlements (SRD 4.5 step 6) needs a real gateway's
 * settlement API; the flagged-order alert covers mismatched webhooks meanwhile.
 */
export async function runPaymentsJob(deps: JobDeps): Promise<{ expired: number; pdfs: number; reminders: number }> {
  const now = deps.clock.now();
  let expired = 0;
  const stale = await OrderModel.find({ status: "pending", expiresAt: op({ $lte: now }) }).limit(200).lean();
  for (const order of stale) {
    if (await withTransaction((session) => cancelUnpaidOrder(order, "cancelled", now, session))) expired += 1;
  }

  let pdfs = 0;
  const missing = await InvoiceModel.find({ pdfFileId: null }, { _id: 1 }).limit(100).lean();
  for (const invoice of missing) if (await ensureInvoicePdf(invoice._id)) pdfs += 1;

  let reminders = 0;
  const grace = await getSetting("payments.subscriptionGraceDays");
  const subscriptionIds = (await ProductModel.find({ type: "subscription" }, { _id: 1 }).lean()).map((product) => product._id);
  if (subscriptionIds.length > 0) {
    const subscriptionOrders = await OrderModel.find({ productId: op({ $in: subscriptionIds }), status: "paid" }, { _id: 1, productName: 1 }).lean();
    const names = new Map(subscriptionOrders.map((order) => [order._id, order.productName]));
    // The period ends `grace` days before access does; remind before the period ends.
    const windowEnd = new Date(now.getTime() + (REMINDER_DAYS + grace) * DAY_MS);
    const ending = await EntitlementModel.find({
      sourceOrderId: op({ $in: [...names.keys()] }),
      revokedAt: null,
      expiresAt: op({ $gt: now, $lte: windowEnd }),
    }).lean();
    for (const entitlement of ending) {
      // Already renewed: a later entitlement for the same feature exists.
      const renewed = await EntitlementModel.exists({ userId: entitlement.userId, featureKey: entitlement.featureKey, scope: entitlement.scope, revokedAt: null, expiresAt: op({ $gt: entitlement.expiresAt }) });
      if (renewed) continue;
      const claimed = await EntitlementModel.updateOne({ _id: entitlement._id, reminderSentAt: null }, { $set: { reminderSentAt: now } });
      if (claimed.modifiedCount === 0) continue;
      const endsOn = new Date((entitlement.expiresAt?.getTime() ?? now.getTime()) - grace * DAY_MS).toISOString().slice(0, 10);
      const result = await notify(entitlement.userId, "payment.renewal_due", { productName: names.get(entitlement.sourceOrderId ?? "") ?? "subscription", endsOn }, deps);
      await sendQueuedEmails(result.deliveryIds, deps);
      reminders += 1;
    }
  }
  return { expired, pdfs, reminders };
}

const noInput = z.object({});

/** POST /api/v1/jobs/payments, every 15 minutes, with the job secret. */
export const paymentsJobDefinition = {
  name: "jobs.payments",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runPaymentsJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { expired: number; pdfs: number; reminders: number }>;
