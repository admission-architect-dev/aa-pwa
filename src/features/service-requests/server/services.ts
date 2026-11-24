import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { CURRENCIES } from "@/features/payments/constants/payment.constants";
import { formatMoney, toMinor } from "@/features/payments/money";
import { createOrder } from "@/features/payments/server/checkout";
import type { ContextHandler } from "@/features/payments/server/fulfilment";
import { ProductModel } from "@/features/payments/server/payment.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";

import { DEFAULT_SERVICE_TYPES, formSchema, type ServiceType, serviceTypeInput, VISA_DISCLAIMER } from "../service-types";
import { SERVICE_STATUSES, type ServiceRequestRecord, ServiceRequestModel, type ServiceStatus, ServiceTypeModel } from "./service.model";

type SvcDeps = Pick<ServerDeps, "env" | "clock" | "email">;

/** SRD 4.14 step 3: quotes are valid for 72 hours. */
export const QUOTE_HOURS = 72;
const STAFF_ROLES: Role[] = ["admin", "super_admin"];
const SERVICE_PRODUCT_SKU = "service-quote";

// ─── Types (SVC-04) ────────────────────────────────────────────────────────

export async function serviceTypes(): Promise<ServiceType[]> {
  const stored = await ServiceTypeModel.find({}).lean();
  const byKey = new Map<string, ServiceType>(DEFAULT_SERVICE_TYPES.map((type) => [type.key, type]));
  for (const record of stored) byKey.set(record.key, { key: record.key, title: record.title, description: record.description, chargeable: record.chargeable, visa: record.visa, fields: record.fields, active: record.active });
  return [...byKey.values()];
}

export const saveServiceTypeDefinition = {
  name: "services.save-type",
  access: { kind: "permission", permission: "service:manage" },
  input: serviceTypeInput,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    await ServiceTypeModel.updateOne({ _id: input.key }, { $set: { ...input, updatedBy: user.id, updatedAt: ctx.deps.clock.now() } }, { upsert: true });
    await recordAudit({ actor: actorOf(user), action: "services.type_saved", targetType: "serviceType", targetId: input.key, meta: ctx.meta, after: input });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof serviceTypeInput, { ok: true }>;

// ─── Status changes and notifications ──────────────────────────────────────

const STATUS_WORDS: Record<ServiceStatus, string> = {
  submitted: "received",
  quoted: "quoted",
  accepted: "accepted",
  paid: "paid",
  in_progress: "in progress",
  completed: "completed",
  cancelled: "cancelled",
};

async function tellStudent(request: Pick<ServiceRequestRecord, "_id" | "studentId" | "typeTitle">, status: ServiceStatus, deps: SvcDeps): Promise<void> {
  const result = await notify(request.studentId, "service.updated", { serviceName: request.typeTitle.toLowerCase(), status: STATUS_WORDS[status], requestId: request._id }, deps);
  await sendQueuedEmails(result.deliveryIds, deps);
}

/** Moves a request between statuses only from the expected ones, with history (SRD 4.14 step 2). */
async function move(requestId: string, from: ServiceStatus[], to: ServiceStatus, by: string, now: Date, extra: Record<string, unknown> = {}): Promise<ServiceRequestRecord | null> {
  return ServiceRequestModel.findOneAndUpdate(
    { _id: requestId, status: op({ $in: from }) },
    { $set: { status: to, updatedAt: now, ...extra }, $push: { history: { status: to, at: now, by } } },
    { returnDocument: "after" },
  ).lean<ServiceRequestRecord>();
}

// ─── Student actions ───────────────────────────────────────────────────────

const submitSchema = z.object({ typeKey: z.string().trim().max(40), data: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,30}$/), z.union([z.string().max(5000), z.number()])) });

/** SVC-01/04: a request validated against its type's form on the server. */
export const submitRequestDefinition = {
  name: "services.submit",
  access: { kind: "authenticated" },
  input: submitSchema,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!["student", "parent"].includes(user.role)) throw new AppError("FORBIDDEN", "Only students can request services.");
    const type = (await serviceTypes()).find((candidate) => candidate.key === input.typeKey && candidate.active);
    if (!type) throw new AppError("NOT_FOUND", "This service isn't available.");
    const now = ctx.deps.clock.now();
    const parsed = formSchema(type, now.toISOString().slice(0, 10)).safeParse(input.data);
    if (!parsed.success) {
      throw new AppError("VALIDATION_FAILED", "Some details are missing or not valid.", parsed.error.issues.map((issue) => ({ field: issue.path.map(String).join("."), code: issue.code, message: issue.message })));
    }
    const extra = Object.keys(input.data).filter((key) => !type.fields.some((item) => item.name === key));
    if (extra.length > 0) throw new AppError("VALIDATION_FAILED", "Some fields aren't part of this form.");
    const [created] = await ServiceRequestModel.create([
      { studentId: user.id, typeKey: type.key, typeTitle: type.title, chargeable: type.chargeable, visa: type.visa, data: parsed.data, status: "submitted", quote: null, orderId: null, messages: [], history: [{ status: "submitted", at: now, by: user.id }], createdAt: now, updatedAt: now },
    ]);
    if (!created) throw new Error("Request not created");
    const deps = ctx.deps;
    ctx.defer(async () => {
      await tellStudent(created, "submitted", deps);
      const staff = await UserModel.find({ role: op({ $in: STAFF_ROLES }), status: "active" }, { _id: 1 }).lean();
      const ids: string[] = [];
      for (const member of staff) ids.push(...(await notify(member._id, "account.notice", { title: "New service request", message: `A student asked for: ${type.title}.` }, deps)).deliveryIds);
      await sendQueuedEmails(ids, deps);
    });
    return { requestId: created._id };
  },
} satisfies GuardDefinition<typeof submitSchema, { requestId: string }>;

const requestIdSchema = z.object({ requestId: z.uuid() });

async function serviceProductId(now: Date): Promise<string> {
  const product = await ProductModel.findOneAndUpdate(
    { sku: SERVICE_PRODUCT_SKU },
    { $setOnInsert: { name: "Service", description: "Quoted service", type: "service", grants: [{ featureKey: "service_request", quantity: 1, validityDays: null }], periodDays: null, active: true, createdAt: now, updatedAt: now } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if (!product) throw new Error("Service product missing");
  return product._id;
}

/**
 * SVC-02: the student accepts a quote; an expired one is 409 QUOTE_EXPIRED.
 * Accepting fixes the quote and creates the order at the quoted (server) price.
 */
export const acceptQuoteDefinition = {
  name: "services.accept",
  access: { kind: "authenticated" },
  input: requestIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const request = await ServiceRequestModel.findOne({ _id: input.requestId, studentId: user.id }).lean<ServiceRequestRecord>();
    if (!request) throw new AppError("NOT_FOUND", "Request not found.");
    if (request.status === "accepted" && request.orderId) return { orderId: request.orderId, redirectUrl: `/payments/${request.orderId}` };
    if (request.status !== "quoted" || !request.quote) throw new AppError("INVALID_STATE", "There's no quote to accept.");
    const now = ctx.deps.clock.now();
    if (now.getTime() > request.quote.validUntil.getTime()) throw new AppError("QUOTE_EXPIRED", "This quote has expired. We'll send you a new one.");
    const moved = await move(request._id, ["quoted"], "accepted", user.id, now);
    if (!moved?.quote) throw new AppError("INVALID_STATE", "This request changed. Refresh and try again.");
    try {
      const order = await createOrder(
        {
          payerId: user.id,
          beneficiaryId: user.id,
          productId: await serviceProductId(now),
          currency: moved.quote.currency,
          couponCode: null,
          idempotencyKey: `svc-${request._id}-${request.history.length}`,
          context: { kind: "service_request", requestId: request._id },
          priceOverride: { amountMinor: moved.quote.amountMinor, currency: moved.quote.currency, label: request.typeTitle },
          expiresInMinutes: 60,
        },
        ctx.deps,
      );
      await ServiceRequestModel.updateOne({ _id: request._id }, { $set: { orderId: order.orderId } });
      return { orderId: order.orderId, redirectUrl: order.redirectUrl ?? `/payments/${order.orderId}` };
    } catch (error) {
      await move(request._id, ["accepted"], "quoted", user.id, ctx.deps.clock.now());
      throw error;
    }
  },
} satisfies GuardDefinition<typeof requestIdSchema, { orderId: string; redirectUrl: string }>;

/** The student cancels before paying. */
export const cancelOwnRequestDefinition = {
  name: "services.cancel-own",
  access: { kind: "authenticated" },
  input: requestIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const request = await ServiceRequestModel.findOne({ _id: input.requestId, studentId: user.id }, { _id: 1 }).lean();
    if (!request) throw new AppError("NOT_FOUND", "Request not found.");
    const moved = await move(request._id, ["submitted", "quoted"], "cancelled", user.id, ctx.deps.clock.now());
    if (!moved) throw new AppError("INVALID_STATE", "This request can't be cancelled now. Send us a message instead.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof requestIdSchema, { ok: true }>;

// ─── Staff actions ─────────────────────────────────────────────────────────

const quoteSchema = z.object({ requestId: z.uuid(), amount: z.string().trim().max(20), currency: z.enum(CURRENCIES), note: z.string().trim().max(1000) });

/** SVC-02: staff price a request; the quote expires after 72 hours. Re-quoting is allowed until accepted. */
export const quoteRequestDefinition = {
  name: "services.quote",
  access: { kind: "permission", permission: "service:manage" },
  input: quoteSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const amountMinor = toMinor(input.amount);
    if (amountMinor === null || amountMinor <= 0) throw new AppError("VALIDATION_FAILED", "Enter the price.", [{ field: "amount", code: "invalid", message: "Enter the price." }]);
    const now = ctx.deps.clock.now();
    const quote = { amountMinor, currency: input.currency, validUntil: new Date(now.getTime() + QUOTE_HOURS * HOUR_MS), note: input.note, quotedBy: user.id, quotedAt: now };
    const moved = await ServiceRequestModel.findOneAndUpdate(
      { _id: input.requestId, chargeable: true, status: op({ $in: ["submitted", "quoted"] as ServiceStatus[] }) },
      { $set: { status: "quoted", quote, updatedAt: now }, $push: { history: { status: "quoted", at: now, by: user.id } } },
      { returnDocument: "after" },
    ).lean<ServiceRequestRecord>();
    if (!moved) throw new AppError("INVALID_STATE", "This request can't be quoted now.");
    await recordAudit({ actor: actorOf(user), action: "services.quoted", targetType: "serviceRequest", targetId: moved._id, meta: ctx.meta, after: { amountMinor, currency: input.currency } });
    const deps = ctx.deps;
    ctx.defer(() => tellStudent(moved, "quoted", deps));
    return { validUntil: quote.validUntil.toISOString() };
  },
} satisfies GuardDefinition<typeof quoteSchema, { validUntil: string }>;

const statusSchema = z.object({ requestId: z.uuid(), status: z.enum(["in_progress", "completed", "cancelled"]) });

/** Staff move work along. Paid requests start only after payment; nothing is ever marked "visa guaranteed" (SVC-03). */
export const setRequestStatusDefinition = {
  name: "services.set-status",
  access: { kind: "permission", permission: "service:manage" },
  input: statusSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const request = await ServiceRequestModel.findById(input.requestId).lean<ServiceRequestRecord>();
    if (!request) throw new AppError("NOT_FOUND", "Request not found.");
    const from: Record<typeof input.status, ServiceStatus[]> = {
      in_progress: request.chargeable ? ["paid"] : ["submitted"],
      completed: ["in_progress"],
      cancelled: ["submitted", "quoted", "accepted", "paid", "in_progress"],
    };
    const moved = await move(request._id, from[input.status], input.status, user.id, ctx.deps.clock.now());
    if (!moved) throw new AppError("INVALID_STATE", `A ${request.status.replace("_", " ")} request can't become ${input.status.replace("_", " ")}.`);
    await recordAudit({ actor: actorOf(user), action: "services.status", targetType: "serviceRequest", targetId: request._id, meta: ctx.meta, before: { status: request.status }, after: { status: input.status } });
    const deps = ctx.deps;
    ctx.defer(() => tellStudent(moved, input.status, deps));
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof statusSchema, { ok: true }>;

const messageSchema = z.object({ requestId: z.uuid(), text: z.string().trim().min(1).max(2000) });

/** SRD 4.14 step 4: messages on the request. Staff replies on visa requests carry the disclaimer (SVC-03). */
export const addMessageDefinition = {
  name: "services.message",
  access: { kind: "authenticated" },
  input: messageSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const staff = user.permissions.has("service:manage");
    const request = await ServiceRequestModel.findOne(staff ? { _id: input.requestId } : { _id: input.requestId, studentId: user.id }).lean<ServiceRequestRecord>();
    if (!request) throw new AppError("NOT_FOUND", "Request not found.");
    const text = staff && request.visa ? `${input.text}\n\n${VISA_DISCLAIMER}` : input.text;
    await ServiceRequestModel.updateOne({ _id: request._id, "messages.199": op({ $exists: false }) }, { $push: { messages: { authorId: user.id, staff, text, at: ctx.deps.clock.now() } } });
    if (staff) {
      const deps = ctx.deps;
      ctx.defer(() => tellStudent(request, request.status, deps));
    }
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof messageSchema, { ok: true }>;

// ─── Payments link (SRD 4.14 step 3) ───────────────────────────────────────

export const serviceContextHandler: ContextHandler = {
  onPaid: async (order, now, session) => {
    if (order.context?.kind !== "service_request") return;
    await ServiceRequestModel.updateOne(
      { _id: order.context.requestId, status: "accepted" },
      { $set: { status: "paid", updatedAt: now }, $push: { history: { status: "paid", at: now, by: "payments" } } },
      { session },
    );
  },
  onCancelled: async (order, now, session) => {
    if (order.context?.kind !== "service_request") return;
    await ServiceRequestModel.updateOne(
      { _id: order.context.requestId, status: "accepted" },
      { $set: { status: "quoted", orderId: null, updatedAt: now }, $push: { history: { status: "quoted", at: now, by: "payments" } } },
      { session },
    );
  },
  onRefunded: async (order, now, session) => {
    if (order.context?.kind !== "service_request") return;
    await ServiceRequestModel.updateOne(
      { _id: order.context.requestId, status: op({ $in: ["paid", "in_progress"] as ServiceStatus[] }) },
      { $set: { status: "cancelled", updatedAt: now }, $push: { history: { status: "cancelled", at: now, by: "payments" } } },
      { session },
    );
  },
};

// ─── Reading ───────────────────────────────────────────────────────────────

export type RequestView = {
  id: string;
  typeTitle: string;
  visa: boolean;
  chargeable: boolean;
  status: ServiceStatus;
  data: Record<string, unknown>;
  quote: { amount: string; validUntil: string; note: string; expired: boolean } | null;
  orderId: string | null;
  messages: { staff: boolean; text: string; at: string }[];
  createdAt: string;
  studentName?: string;
  studentEmail?: string;
};

function toView(request: ServiceRequestRecord, now: Date): RequestView {
  return {
    id: request._id,
    typeTitle: request.typeTitle,
    visa: request.visa,
    chargeable: request.chargeable,
    status: request.status,
    data: request.data,
    quote: request.quote
      ? { amount: formatMoney(request.quote.amountMinor, request.quote.currency), validUntil: request.quote.validUntil.toISOString(), note: request.quote.note, expired: now > request.quote.validUntil }
      : null,
    orderId: request.orderId,
    messages: request.messages.map((message) => ({ staff: message.staff, text: message.text, at: message.at.toISOString() })),
    createdAt: request.createdAt.toISOString(),
  };
}

export async function listOwnRequests(user: SessionUser, now: Date): Promise<RequestView[]> {
  return (await ServiceRequestModel.find({ studentId: user.id }).sort({ _id: -1 }).limit(100).lean<ServiceRequestRecord[]>()).map((request) => toView(request, now));
}

export async function getOwnRequest(user: SessionUser, requestId: string, now: Date): Promise<RequestView | null> {
  const request = await ServiceRequestModel.findOne({ _id: requestId, studentId: user.id }).lean<ServiceRequestRecord>();
  return request ? toView(request, now) : null;
}

export async function listRequestsForStaff(status: ServiceStatus | null, now: Date): Promise<RequestView[]> {
  const requests = await ServiceRequestModel.find(status ? { status } : {}).sort({ _id: -1 }).limit(200).lean<ServiceRequestRecord[]>();
  const users = await UserModel.find({ _id: op({ $in: requests.map((request) => request.studentId) }) }, { name: 1, email: 1 }).lean();
  const byId = new Map(users.map((user) => [user._id, user]));
  return requests.map((request) => ({ ...toView(request, now), studentName: byId.get(request.studentId)?.name, studentEmail: byId.get(request.studentId)?.email }));
}

export async function getRequestForStaff(requestId: string, now: Date): Promise<RequestView | null> {
  const request = await ServiceRequestModel.findById(requestId).lean<ServiceRequestRecord>();
  if (!request) return null;
  const student = await UserModel.findById(request.studentId, { name: 1, email: 1 }).lean();
  return { ...toView(request, now), studentName: student?.name, studentEmail: student?.email };
}

export { SERVICE_STATUSES };
