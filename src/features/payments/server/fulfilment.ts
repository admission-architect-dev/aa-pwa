import "server-only";

import type { ClientSession } from "mongoose";

import type { OrderContext, OrderRecord } from "./payment.model";

/**
 * What happens to the thing an order is for (a held booking, a service request,
 * an internship place) when the order is paid, cancelled or refunded. Modules
 * register a handler for their context kind; payments never imports them
 * directly, so there are no import cycles.
 */
export type ContextHandler = {
  onPaid?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
  /** Unpaid order expired or failed: release holds. */
  onCancelled?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
  /** PAY-06: e.g. cancel future bookings. */
  onRefunded?: (order: OrderRecord, now: Date, session: ClientSession) => Promise<void>;
};

type ContextKind = NonNullable<OrderContext>["kind"];

const KEY = Symbol.for("admission-architect.payment-context-handlers");

function handlers(): Map<ContextKind, ContextHandler> {
  let map: unknown = Reflect.get(globalThis, KEY);
  if (!(map instanceof Map)) {
    map = new Map<ContextKind, ContextHandler>();
    Reflect.set(globalThis, KEY, map);
  }
  return map as Map<ContextKind, ContextHandler>;
}

export function registerContextHandler(kind: ContextKind, handler: ContextHandler): void {
  handlers().set(kind, handler);
}

export function contextHandlerFor(order: Pick<OrderRecord, "context">): ContextHandler | null {
  return order.context ? (handlers().get(order.context.kind) ?? null) : null;
}
