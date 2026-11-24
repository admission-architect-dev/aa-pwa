import "server-only";

import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";

import type { OrderStatus } from "../constants/payment.constants";
import { InvoiceModel, OrderModel, type OrderRecord, RefundModel } from "./payment.model";

export type OrderView = {
  id: string;
  productName: string;
  status: OrderStatus;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  refundedMinor: number;
  couponCode: string | null;
  gateway: string | null;
  forSomeoneElse: boolean;
  createdAt: string;
  paidAt: string | null;
};

function toView(order: OrderRecord, viewerId: string | null): OrderView {
  return {
    id: order._id,
    productName: order.productName,
    status: order.status,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    totalMinor: order.totalMinor,
    refundedMinor: order.refundedMinor,
    couponCode: order.couponCode,
    gateway: order.gateway,
    forSomeoneElse: viewerId !== null && order.beneficiaryId !== viewerId,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
  };
}

/** Orders the person paid for or that were bought for them (RBAC-02). */
export async function listOwnOrders(user: SessionUser): Promise<OrderView[]> {
  const orders = await OrderModel.find({ $or: [{ payerId: user.id }, { beneficiaryId: user.id }] }).sort({ _id: -1 }).limit(100).lean();
  return orders.map((order) => toView(order, user.id));
}

export async function getOwnOrder(user: SessionUser, orderId: string): Promise<(OrderView & { invoices: { id: string; number: string; kind: string }[]; isPayer: boolean }) | null> {
  const order = await OrderModel.findOne({ _id: orderId, $or: [{ payerId: user.id }, { beneficiaryId: user.id }] }).lean();
  if (!order) return null;
  const invoices = await InvoiceModel.find({ orderId }, { number: 1, kind: 1 }).sort({ issuedAt: 1 }).lean();
  return { ...toView(order, user.id), isPayer: order.payerId === user.id, invoices: invoices.map((invoice) => ({ id: invoice._id, number: invoice.number, kind: invoice.kind })) };
}

export type AdminOrderView = OrderView & { payerEmail: string; beneficiaryEmail: string; flaggedReason: string | null };

/** Staff list (payment:read), newest first, optionally by status. */
export async function listOrdersForAdmin(status: OrderStatus | null): Promise<AdminOrderView[]> {
  const orders = await OrderModel.find(status ? { status } : {}).sort({ _id: -1 }).limit(200).lean();
  const ids = [...new Set(orders.flatMap((order) => [order.payerId, order.beneficiaryId]))];
  const users = await UserModel.find({ _id: op({ $in: ids }) }, { email: 1 }).lean();
  const emails = new Map(users.map((user) => [user._id, user.email]));
  return orders.map((order) => ({
    ...toView(order, null),
    payerEmail: emails.get(order.payerId) ?? "",
    beneficiaryEmail: emails.get(order.beneficiaryId) ?? "",
    flaggedReason: order.flaggedReason,
  }));
}

export async function getOrderForAdmin(orderId: string): Promise<(AdminOrderView & { refunds: { amountMinor: number; reason: string; createdAt: string }[]; invoices: { id: string; number: string; kind: string }[] }) | null> {
  const [order] = await OrderModel.find({ _id: orderId }).limit(1).lean();
  if (!order) return null;
  const [users, refunds, invoices] = await Promise.all([
    UserModel.find({ _id: op({ $in: [order.payerId, order.beneficiaryId] }) }, { email: 1 }).lean(),
    RefundModel.find({ orderId }).sort({ createdAt: 1 }).lean(),
    InvoiceModel.find({ orderId }, { number: 1, kind: 1 }).sort({ issuedAt: 1 }).lean(),
  ]);
  const emails = new Map(users.map((user) => [user._id, user.email]));
  return {
    ...toView(order, null),
    payerEmail: emails.get(order.payerId) ?? "",
    beneficiaryEmail: emails.get(order.beneficiaryId) ?? "",
    flaggedReason: order.flaggedReason,
    refunds: refunds.map((refund) => ({ amountMinor: refund.amountMinor, reason: refund.reason, createdAt: refund.createdAt.toISOString() })),
    invoices: invoices.map((invoice) => ({ id: invoice._id, number: invoice.number, kind: invoice.kind })),
  };
}
