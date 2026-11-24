import clsx from "clsx";

import { ORDER_STATUS_LABELS, type OrderStatus } from "../constants/payment.constants";

const TONE: Record<OrderStatus, string> = {
  pending: "bg-canvas text-ink-muted",
  paid: "bg-brand-soft text-brand-strong",
  failed: "bg-danger-soft text-danger",
  cancelled: "bg-canvas text-ink-muted",
  refunded: "bg-canvas text-ink",
  partially_refunded: "bg-canvas text-ink",
  flagged: "bg-danger-soft text-danger",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={clsx("rounded-full px-2.5 py-0.5 text-sm font-semibold", TONE[status])}>{ORDER_STATUS_LABELS[status]}</span>;
}

export const formatDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(iso));
