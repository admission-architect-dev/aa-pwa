import "server-only";

import type { ClientSession } from "mongoose";

import type { OrderContext, OrderRecord } from "./payment.model";

/**
 * What happens to the thing an order is for (a held booking, a service request,
 * an internship place) when the order is paid, cancelled or refunded. Each
 * module exports its handler and it is loaded here on demand, so payments works
 * the same whichever route received the webhook, without import cycles.
 */
export type ContextHandler = {
  /** Runs after the order's entitlements are granted, in the same transaction. */
  onPaid?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
  /** Unpaid order expired or failed: release holds. */
  onCancelled?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
  /** PAY-06: e.g. cancel future bookings. */
  onRefunded?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
};

type ContextKind = NonNullable<OrderContext>["kind"];

const LOADERS: Record<ContextKind, () => Promise<ContextHandler | null>> = {
  booking: async () => (await import("@/features/bookings/server/booking-payments")).bookingContextHandler,
  service_request: async () => (await import("@/features/service-requests/server/services")).serviceContextHandler,
  internship: async () => (await import("@/features/internships/server/intern-applications")).internshipContextHandler,
};

export async function contextHandlerFor(order: Pick<OrderRecord, "context">): Promise<ContextHandler | null> {
  return order.context ? LOADERS[order.context.kind]() : null;
}
