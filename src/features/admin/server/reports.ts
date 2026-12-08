import "server-only";

import { z } from "zod";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { LeadModel } from "@/features/leads/server/lead.model";
import { ExamAttemptModel } from "@/features/mock-engine/server/engine.model";
import { OrderModel } from "@/features/payments/server/payment.model";
import { ServiceRequestModel } from "@/features/service-requests/server/service.model";
import { SpeakingAttemptModel } from "@/features/speaking-ai/server/speaking.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { putFile, readFile } from "@/lib/storage/file-store";
import { DAY_MS } from "@/lib/time/clock";

const PAID = ["paid", "partially_refunded", "refunded"] as const;

export type Reports = {
  registrations: { total: number; last30: number; byRole: Record<string, number>; byDay: { day: string; count: number }[] };
  funnel: { leads: number; leadsConverted: number; students: number; payingCustomers: number };
  revenue: { product: string; currency: string; orders: number; netMinor: number }[];
  mocks: { exam: string; completed: number; averageOverall: number | null }[];
  speaking: { done: number; averageBand: number | null };
  bookings: Record<string, number>;
  services: Record<string, number>;
};

/** ADM reports: registrations, funnel, revenue by product, mock and speaking use, bookings and services. */
export async function computeReports(now: Date): Promise<Reports> {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const [total, last30, byRole, byDay, leads, leadsConverted, students, payers, revenue, mocks, speaking, bookings, services] = await Promise.all([
    UserModel.countDocuments({}),
    UserModel.countDocuments({ createdAt: op({ $gte: since }) }),
    UserModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    UserModel.aggregate<{ _id: string; count: number }>([{ $match: { createdAt: op({ $gte: since }) } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    LeadModel.countDocuments({}),
    LeadModel.countDocuments({ userId: op({ $ne: null }) }),
    UserModel.countDocuments({ role: "student", status: "active" }),
    OrderModel.distinct("payerId", { status: op({ $in: [...PAID] }) }),
    OrderModel.aggregate<{ _id: { product: string; currency: string }; orders: number; net: number }>([
      { $match: { status: op({ $in: [...PAID] }) } },
      { $group: { _id: { product: "$productName", currency: "$currency" }, orders: { $sum: 1 }, net: { $sum: { $subtract: ["$totalMinor", "$refundedMinor"] } } } },
      { $sort: { net: -1 } },
    ]),
    ExamAttemptModel.aggregate<{ _id: string; completed: number; average: number | null }>([{ $match: { status: "completed" } }, { $group: { _id: "$exam", completed: { $sum: 1 }, average: { $avg: "$result.overall" } } }]),
    SpeakingAttemptModel.aggregate<{ _id: null; done: number; average: number | null }>([{ $match: { status: "done" } }, { $group: { _id: null, done: { $sum: 1 }, average: { $avg: "$result.overall" } } }]),
    BookingModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ServiceRequestModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
  ]);
  const round = (value: number | null | undefined) => (value === null || value === undefined ? null : Math.round(value * 10) / 10);
  return {
    registrations: { total, last30, byRole: Object.fromEntries(byRole.map((row) => [row._id, row.count])), byDay: byDay.map((row) => ({ day: row._id, count: row.count })) },
    funnel: { leads, leadsConverted, students, payingCustomers: payers.length },
    revenue: revenue.map((row) => ({ product: row._id.product, currency: row._id.currency, orders: row.orders, netMinor: row.net })),
    mocks: mocks.map((row) => ({ exam: row._id, completed: row.completed, averageOverall: round(row.average) })),
    speaking: { done: speaking[0]?.done ?? 0, averageBand: round(speaking[0]?.average) },
    bookings: Object.fromEntries(bookings.map((row) => [row._id, row.count])),
    services: Object.fromEntries(services.map((row) => [row._id, row.count])),
  };
}

// ─── CSV exports (ADM-03) ──────────────────────────────────────────────────

/** Quotes a CSV cell and stops spreadsheet formula injection (=, +, -, @ at the start). */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export const EXPORT_ROW_LIMIT = 10_000;
const EXPORT_KINDS = ["users", "leads", "orders"] as const;

const exportSchema = z.object({ kind: z.enum(EXPORT_KINDS) });

/**
 * ADM-03: CSV exports with personal data. Every export is audited and
 * watermarked with the exporter's id (a first line and a column). Over 10,000
 * rows needs a Super Admin.
 */
export const exportCsvDefinition = {
  name: "admin.export",
  access: { kind: "permission", permission: "user:read" },
  input: exportSchema,
  rateLimit: { limit: 30, windowMs: 60 * 60_000 },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const limit = user.role === "super_admin" ? 1_000_000 : EXPORT_ROW_LIMIT;
    let header: string[];
    let rows: unknown[][];
    if (input.kind === "users") {
      const total = await UserModel.countDocuments({});
      if (total > limit) throw new AppError("FORBIDDEN", "Exports over 10,000 rows need a Super Admin.");
      const users = await UserModel.find({}, { name: 1, email: 1, role: 1, status: 1, countryCode: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean();
      header = ["id", "name", "email", "role", "status", "country", "created"];
      rows = users.map((row) => [row._id, row.name, row.email, row.role, row.status, row.countryCode, row.createdAt]);
    } else if (input.kind === "leads") {
      const total = await LeadModel.countDocuments({});
      if (total > limit) throw new AppError("FORBIDDEN", "Exports over 10,000 rows need a Super Admin.");
      const leads = await LeadModel.find({}, { name: 1, email: 1, phone: 1, destination: 1, source: 1, status: 1, marketingConsent: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean();
      header = ["id", "name", "email", "phone", "destination", "source", "status", "marketing_consent", "created"];
      rows = leads.map((row) => [row._id, row.name, row.email, row.phone, row.destination, row.source, row.status, row.marketingConsent, row.createdAt]);
    } else {
      const total = await OrderModel.countDocuments({});
      if (total > limit) throw new AppError("FORBIDDEN", "Exports over 10,000 rows need a Super Admin.");
      const orders = await OrderModel.find({}, { payerId: 1, productName: 1, status: 1, currency: 1, totalMinor: 1, refundedMinor: 1, paidAt: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean();
      header = ["id", "payer_id", "product", "status", "currency", "total", "refunded", "paid_at", "created"];
      rows = orders.map((row) => [row._id, row.payerId, row.productName, row.status, row.currency, (row.totalMinor / 100).toFixed(2), (row.refundedMinor / 100).toFixed(2), row.paidAt, row.createdAt]);
    }
    const lines = [
      `# Admission Architect ${input.kind} export. Exported by ${user.id} at ${now.toISOString()}. Confidential: personal data.`,
      [...header, "exported_by"].map(csvCell).join(","),
      ...rows.map((row) => [...row, user.id].map(csvCell).join(",")),
    ];
    await recordAudit({ actor: actorOf(user), action: "data.exported", targetType: "export", targetId: input.kind, meta: ctx.meta, after: { kind: input.kind, rows: rows.length } });
    return { csv: `${lines.join("\r\n")}\r\n`, filename: `${input.kind}-${now.toISOString().slice(0, 10)}.csv` };
  },
} satisfies GuardDefinition<typeof exportSchema, { csv: string; filename: string }>;

// ─── Audit log viewer and archive (AUD-01, AUD-02) ─────────────────────────

/**
 * actor/target keep the raw "role id" / "type id" text (filters and exports use ids). B17: actorName and
 * targetName add the person's name for user actors and user targets ("Deleted account" when the
 * account is gone); null for jobs, visitors and non-person targets.
 */
export type AuditRow = {
  id: string;
  at: string;
  actor: string;
  actorId: string | null;
  actorRole: string | null;
  actorName: string | null;
  action: string;
  target: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  ip: string | null;
  before: unknown;
  after: unknown;
};

/** Shown when an audit entry names an account that no longer exists. */
export const DELETED_ACCOUNT = "Deleted account";

export async function listAudit(filter: { action?: string; targetId?: string; actorId?: string; before?: string }): Promise<AuditRow[]> {
  const query: Record<string, unknown> = {};
  if (filter.action) query.action = op({ $regex: `^${filter.action.replace(/[^\w.-]/g, "")}` });
  if (filter.targetId) query.targetId = filter.targetId.slice(0, 64);
  if (filter.actorId) query["actor.id"] = filter.actorId.slice(0, 64);
  if (filter.before && !Number.isNaN(Date.parse(filter.before))) query.createdAt = op({ $lt: new Date(filter.before) });
  const entries = await AuditEntryModel.find(query).sort({ createdAt: -1 }).limit(100).lean();
  // B17: every person on this page of entries, in one query.
  const personIds = new Set<string>();
  for (const entry of entries) {
    if (entry.actor.type === "user") personIds.add(entry.actor.id);
    if (entry.targetType === "user" && entry.targetId) personIds.add(entry.targetId);
  }
  const names = new Map(
    personIds.size > 0 ? (await UserModel.find({ _id: op({ $in: [...personIds] }) }, { name: 1 }).lean()).map((person) => [person._id, person.name]) : [],
  );
  const nameOf = (id: string) => names.get(id) ?? DELETED_ACCOUNT;
  return entries.map((entry) => ({
    id: entry._id,
    at: entry.createdAt.toISOString(),
    actor: entry.actor.type === "user" ? `${entry.actor.role} ${entry.actor.id}` : entry.actor.type === "system" ? `job ${entry.actor.job}` : "guest",
    actorId: entry.actor.type === "user" ? entry.actor.id : null,
    actorRole: entry.actor.type === "user" ? entry.actor.role : null,
    actorName: entry.actor.type === "user" ? nameOf(entry.actor.id) : null,
    action: entry.action,
    target: `${entry.targetType}${entry.targetId ? ` ${entry.targetId}` : ""}`,
    targetType: entry.targetType,
    targetId: entry.targetId,
    targetName: entry.targetType === "user" && entry.targetId ? nameOf(entry.targetId) : null,
    ip: entry.ip,
    before: entry.before,
    after: entry.after,
  }));
}

/**
 * AUD-02: each day's entries are copied to separate storage (a JSON-lines
 * file) and the copy is read back to check the counts match. Idempotent per day.
 */
export async function exportAuditDay(day: string, deps: Pick<ServerDeps, "clock">): Promise<{ day: string; count: number; verified: boolean; skipped: boolean }> {
  const archive = AuditEntryModel.db.collection<{ _id: string; count: number; fileId: string; verified: boolean; exportedAt: Date }>("auditArchives");
  if (await archive.findOne({ _id: day, verified: true })) return { day, count: 0, verified: true, skipped: true };
  const start = new Date(`${day}T00:00:00Z`);
  const end = new Date(start.getTime() + DAY_MS);
  const entries = await AuditEntryModel.find({ createdAt: op({ $gte: start, $lt: end }) }).sort({ createdAt: 1 }).lean();
  const text = entries.map((entry) => JSON.stringify(entry)).join("\n");
  const fileId = await putFile(new TextEncoder().encode(text), { ownerId: "audit-archive", kind: "audit-archive", contentType: "application/x-ndjson" }, `audit-${day}.jsonl`);
  const stored = await readFile(fileId);
  const readBack = stored ? new TextDecoder().decode(stored.bytes).split("\n").filter(Boolean).length : -1;
  const verified = readBack === entries.length;
  await archive.updateOne({ _id: day }, { $set: { count: entries.length, fileId, verified, exportedAt: deps.clock.now() } }, { upsert: true });
  if (!verified) console.error(JSON.stringify({ level: "error", event: "audit.archive_mismatch", day, expected: entries.length, got: readBack }));
  return { day, count: entries.length, verified, skipped: false };
}

const noInput = z.object({});

/** POST /api/v1/jobs/audit-export, daily: archives yesterday's audit log. */
export const auditExportJobDefinition = {
  name: "jobs.audit-export",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => {
    const yesterday = new Date(ctx.deps.clock.now().getTime() - DAY_MS).toISOString().slice(0, 10);
    return exportAuditDay(yesterday, ctx.deps);
  },
} satisfies GuardDefinition<typeof noInput, { day: string; count: number; verified: boolean; skipped: boolean }>;
