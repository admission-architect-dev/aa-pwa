import "server-only";

import type { ClientSession } from "mongoose";
import { z } from "zod";

import { LEGAL_LOCATION, LEGAL_NAME, PRIVACY_EMAIL } from "@/config/legal";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { createTextPdf } from "@/lib/files/pdf";
import { putFile, readFile } from "@/lib/storage/file-store";

import { formatMoney } from "../money";
import { CounterModel, InvoiceModel, type InvoiceLine, type InvoiceRecord, OrderModel, type OrderRecord } from "./payment.model";

const SERIES = { invoice: { counter: "invoice", prefix: "AA" }, credit_note: { counter: "credit_note", prefix: "AA-CN" } } as const;

/**
 * PAY-07: the next number in the series. Must run in the same transaction as
 * the invoice insert, so an aborted issue rolls the counter back: no gaps.
 */
async function nextNumber(kind: keyof typeof SERIES, session: ClientSession): Promise<string> {
  const series = SERIES[kind];
  const counter = await CounterModel.findOneAndUpdate({ _id: series.counter }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after", session }).lean();
  return `${series.prefix}-${String(counter?.seq ?? 0).padStart(6, "0")}`;
}

/** Issues the invoice for a paid order, inside the payment transaction. */
export async function issueInvoice(order: OrderRecord, now: Date, session: ClientSession): Promise<string> {
  const existing = await InvoiceModel.findOne({ orderId: order._id, kind: "invoice" }).session(session).lean();
  if (existing) return existing._id;
  const buyer = await UserModel.findById(order.payerId, { name: 1, email: 1 }).session(session).lean();
  const lines: InvoiceLine[] = [{ description: order.productName, amountMinor: order.subtotalMinor }];
  if (order.discountMinor > 0) lines.push({ description: `Discount${order.couponCode ? ` (${order.couponCode})` : ""}`, amountMinor: -order.discountMinor });
  const sellerTaxId = (await getSetting("payments.sellerTaxId")) || null;
  const [invoice] = await InvoiceModel.create(
    [
      {
        number: await nextNumber("invoice", session),
        kind: "invoice",
        orderId: order._id,
        correctsInvoiceId: null,
        sellerName: LEGAL_NAME,
        sellerTaxId,
        buyerId: order.payerId,
        buyerName: buyer?.name ?? "Customer",
        buyerEmail: buyer?.email ?? null,
        currency: order.currency,
        lines,
        totalMinor: order.totalMinor,
        issuedAt: now,
        pdfFileId: null,
      },
    ],
    { session },
  );
  return invoice?._id ?? "";
}

/** PAY-06/07: a refund is corrected with a credit note, never by editing the invoice. */
export async function issueCreditNote(order: OrderRecord, amountMinor: number, reason: string, now: Date, session: ClientSession): Promise<string> {
  const invoice = await InvoiceModel.findOne({ orderId: order._id, kind: "invoice" }).session(session).lean();
  const [note] = await InvoiceModel.create(
    [
      {
        number: await nextNumber("credit_note", session),
        kind: "credit_note",
        orderId: order._id,
        correctsInvoiceId: invoice?._id ?? null,
        sellerName: invoice?.sellerName ?? LEGAL_NAME,
        sellerTaxId: invoice?.sellerTaxId ?? null,
        buyerId: order.payerId,
        buyerName: invoice?.buyerName ?? "Customer",
        buyerEmail: invoice?.buyerEmail ?? null,
        currency: order.currency,
        lines: [{ description: `Refund: ${reason}`.slice(0, 200), amountMinor: -amountMinor }],
        totalMinor: -amountMinor,
        issuedAt: now,
        pdfFileId: null,
      },
    ],
    { session },
  );
  return note?._id ?? "";
}

function invoicePdf(invoice: InvoiceRecord): Uint8Array {
  const money = (minor: number) => formatMoney(minor, invoice.currency);
  const title = invoice.kind === "invoice" ? "Invoice" : "Credit note";
  return createTextPdf(
    [
      { text: `${title} ${invoice.number}`, size: 18, bold: true },
      { text: `${invoice.sellerName}, ${LEGAL_LOCATION}`, gapBefore: 10 },
      ...(invoice.sellerTaxId ? [{ text: `NTN: ${invoice.sellerTaxId}` }] : []),
      { text: PRIVACY_EMAIL },
      { text: `Issued: ${invoice.issuedAt.toISOString().slice(0, 10)}`, gapBefore: 10 },
      { text: `Billed to: ${invoice.buyerName}${invoice.buyerEmail ? ` (${invoice.buyerEmail})` : ""}` },
      { text: "Items", bold: true, gapBefore: 16 },
      ...invoice.lines.map((line) => ({ text: `${line.description}   ${money(line.amountMinor)}` })),
      { text: `Total: ${money(invoice.totalMinor)}`, bold: true, gapBefore: 10 },
      { text: "Thank you. This document was generated electronically.", size: 9, gapBefore: 24 },
    ],
    `${title} ${invoice.number}`,
  );
}

/** Creates the PDF once and attaches it. The invoice data itself never changes. */
export async function ensureInvoicePdf(invoiceId: string): Promise<string | null> {
  const invoice = await InvoiceModel.findById(invoiceId).lean();
  if (!invoice) return null;
  if (invoice.pdfFileId) return invoice.pdfFileId;
  const fileId = await putFile(invoicePdf(invoice), { ownerId: invoice.buyerId, kind: "invoice", contentType: "application/pdf" }, `${invoice.number}.pdf`);
  const attached = await InvoiceModel.updateOne({ _id: invoiceId, pdfFileId: null }, { $set: { pdfFileId: fileId } });
  return attached.modifiedCount === 1 ? fileId : ((await InvoiceModel.findById(invoiceId, { pdfFileId: 1 }).lean())?.pdfFileId ?? null);
}

export type InvoiceView = { id: string; number: string; kind: "invoice" | "credit_note"; orderId: string; totalMinor: number; currency: string; issuedAt: string };

export async function listInvoicesForUser(userId: string): Promise<InvoiceView[]> {
  const invoices = await InvoiceModel.find({ buyerId: userId }).sort({ issuedAt: -1 }).limit(100).lean();
  return invoices.map((invoice) => ({
    id: invoice._id,
    number: invoice.number,
    kind: invoice.kind,
    orderId: invoice.orderId,
    totalMinor: invoice.totalMinor,
    currency: invoice.currency,
    issuedAt: invoice.issuedAt.toISOString(),
  }));
}

const invoiceIdSchema = z.object({ id: z.uuid() });

/** GET /api/v1/invoices?id=…: the buyer, the order's beneficiary, or staff with payment:read. */
export const downloadInvoiceDefinition = {
  name: "payments.download-invoice",
  access: { kind: "authenticated" },
  input: invoiceIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const invoice = await InvoiceModel.findById(input.id).lean();
    if (!invoice) throw new AppError("NOT_FOUND", "Invoice not found.");
    const order = await OrderModel.findById(invoice.orderId, { payerId: 1, beneficiaryId: 1 }).lean();
    const allowed = invoice.buyerId === user.id || order?.beneficiaryId === user.id || user.permissions.has("payment:read");
    if (!allowed) throw new AppError("NOT_FOUND", "Invoice not found.");
    const fileId = await ensureInvoicePdf(invoice._id);
    const file = fileId ? await readFile(fileId) : null;
    if (!file) throw new AppError("NOT_FOUND", "Invoice not found.");
    return { bytes: file.bytes, number: invoice.number };
  },
} satisfies GuardDefinition<typeof invoiceIdSchema, { bytes: Uint8Array; number: string }>;
