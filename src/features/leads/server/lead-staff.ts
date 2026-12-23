import "server-only";

import type { QueryFilter } from "mongoose";
import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { decodeCursor, encodeCursor, type Page, pageQuerySchema } from "@/lib/pagination/cursor";
import { toPlainText } from "@/lib/text/plain-text";

import {
  type EnquiryKind,
  enquiryKindOf,
  LEAD_ADMIN_ROLES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TRANSITIONS,
  type LeadActivityType,
  type LeadDestination,
  type LeadLevel,
  type LeadSource,
  type LeadStatus,
} from "../constants/lead.constants";
import { type Lead, LeadActivityModel, LeadModel, type LeadUtm } from "./lead.model";

export type LeadStaffView = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  source: LeadSource;
  destination: LeadDestination;
  level: LeadLevel | null;
  lastMessage: string | null;
  marketingConsent: boolean;
  utm: LeadUtm;
  status: LeadStatus;
  lostReason: string | null;
  ownerId: string | null;
  /** Null when nobody has it. */
  ownerName: string | null;
  /** From the latest message; null for IELTS samples, which aren't enquiries. */
  enquiryKind: EnquiryKind | null;
  slaDueAt: string;
  isOverdue: boolean;
  submissionCount: number;
  createdAt: string;
};

export type LeadActivityView = {
  id: string;
  type: LeadActivityType;
  data: Record<string, unknown> | null;
  actorId: string | null;
  /** Set on "assigned": names, or null for unassigned. */
  assignment: { from: string | null; to: string | null } | null;
  createdAt: string;
};

export type LeadDetail = { lead: LeadStaffView; activities: LeadActivityView[] };

const FORMER_STAFF = "Former staff member";

async function namesOf(ids: readonly (string | null)[]): Promise<(id: string | null) => string | null> {
  const known = [...new Set(ids.filter((id): id is string => id !== null))];
  const people = known.length > 0 ? await UserModel.find({ _id: op({ $in: known }) }, { name: 1 }).lean() : [];
  const names = new Map(people.map((person) => [person._id, person.name]));
  return (id) => (id === null ? null : (names.get(id) ?? FORMER_STAFF));
}

/** A lead keeps its first message's UTM (LEAD-05), so a repeat's is read from its activity. */
async function latestKinds(leads: readonly Lead[]): Promise<Map<string, EnquiryKind>> {
  const kinds = new Map(leads.map((lead) => [lead._id, enquiryKindOf(lead.utm)]));
  const repeated = leads.filter((lead) => lead.submissionCount > 1).map((lead) => lead._id);
  if (repeated.length === 0) return kinds;
  const latest = await LeadActivityModel.aggregate<{ _id: string; utm: LeadUtm | null }>([
    { $match: { leadId: { $in: repeated }, type: "resubmitted" } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: { _id: "$leadId", utm: { $last: "$data.utm" } } },
  ]);
  for (const { _id, utm } of latest) kinds.set(_id, enquiryKindOf(utm));
  return kinds;
}

async function toStaffViews(leads: readonly Lead[], now: Date): Promise<LeadStaffView[]> {
  const [nameOf, kinds] = await Promise.all([namesOf(leads.map((lead) => lead.ownerId)), latestKinds(leads)]);
  return leads.map((lead) => toStaffView(lead, now, nameOf(lead.ownerId), lead.source === "ielts_sample" ? null : (kinds.get(lead._id) ?? null)));
}

function toStaffView(lead: Lead, now: Date, ownerName: string | null, enquiryKind: EnquiryKind | null): LeadStaffView {
  return {
    id: lead._id,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    source: lead.source,
    destination: lead.destination,
    level: lead.level,
    lastMessage: lead.lastMessage,
    marketingConsent: lead.marketingConsent,
    utm: { source: lead.utm.source, medium: lead.utm.medium, campaign: lead.utm.campaign },
    status: lead.status,
    lostReason: lead.lostReason,
    ownerId: lead.ownerId,
    ownerName,
    enquiryKind,
    slaDueAt: lead.slaDueAt.toISOString(),
    isOverdue: lead.status === "new" && now.getTime() > lead.slaDueAt.getTime(),
    submissionCount: lead.submissionCount,
    createdAt: lead.createdAt.toISOString(),
  };
}

/** RBAC-02: Admins see every lead; everyone else only those assigned to them. */
function ownershipScope(user: SessionUser): QueryFilter<Lead> {
  return LEAD_ADMIN_ROLES.includes(user.role) ? {} : { ownerId: user.id };
}

export const listLeadsSchema = pageQuerySchema.extend({
  status: z.enum(LEAD_STATUSES).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
});
export type ListLeadsQuery = z.output<typeof listLeadsSchema>;

const cursorSchema = z.object({ id: z.uuid() });

export async function listLeadsFor(user: SessionUser, query: ListLeadsQuery, now: Date): Promise<Page<LeadStaffView>> {
  const filter: QueryFilter<Lead> = { ...ownershipScope(user) };
  if (query.status) filter.status = query.status;
  if (query.source) filter.source = query.source;
  if (query.cursor) filter._id = op({ $lt: decodeCursor(query.cursor, cursorSchema).id });
  const rows = await LeadModel.find(filter).sort({ _id: -1 }).limit(query.limit + 1).lean();
  const pageRows = rows.slice(0, query.limit);
  const last = pageRows.at(-1);
  return {
    items: await toStaffViews(pageRows, now),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ id: last._id }) : null,
  };
}

export async function getLeadFor(user: SessionUser, leadId: string, now: Date): Promise<LeadDetail> {
  const lead = await LeadModel.findOne({ _id: leadId, ...ownershipScope(user) }).lean();
  if (!lead) throw new AppError("NOT_FOUND", "Lead not found.");
  const activities = await LeadActivityModel.find({ leadId }).sort({ createdAt: 1, _id: 1 }).limit(200).lean();
  const idIn = (activity: (typeof activities)[number], key: "fromId" | "toId") => (typeof activity.data?.[key] === "string" ? activity.data[key] : null);
  const assigned = activities.filter((activity) => activity.type === "assigned");
  const [[view], nameOf] = await Promise.all([toStaffViews([lead], now), namesOf(assigned.flatMap((activity) => [idIn(activity, "fromId"), idIn(activity, "toId")]))]);
  if (!view) throw new Error("Lead view missing");
  return {
    lead: view,
    activities: activities.map((activity) => ({
      id: activity._id,
      type: activity.type,
      data: activity.data,
      actorId: activity.actorId,
      assignment: activity.type === "assigned" ? { from: nameOf(idIn(activity, "fromId")), to: nameOf(idIn(activity, "toId")) } : null,
      createdAt: activity.createdAt.toISOString(),
    })),
  };
}

function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

export const listLeadsDefinition = {
  name: "leads.list",
  access: { kind: "permission", permission: "lead:read" },
  input: listLeadsSchema,
  handler: (input, ctx) => listLeadsFor(requireUser(ctx.user), input, ctx.deps.clock.now()),
} satisfies GuardDefinition<typeof listLeadsSchema, Page<LeadStaffView>>;

const leadIdSchema = z.object({ leadId: z.uuid() });

export const getLeadDefinition = {
  name: "leads.get",
  access: { kind: "permission", permission: "lead:read" },
  input: leadIdSchema,
  handler: (input, ctx) => getLeadFor(requireUser(ctx.user), input.leadId, ctx.deps.clock.now()),
} satisfies GuardDefinition<typeof leadIdSchema, LeadDetail>;

export const changeLeadStatusSchema = z
  .object({
    leadId: z.uuid(),
    status: z.enum(LEAD_STATUSES),
    lostReason: z
      .string()
      .max(500, "Use 500 characters or fewer")
      .transform((value) => toPlainText(value))
      .optional(),
  })
  .refine((body) => body.status !== "lost" || Boolean(body.lostReason), {
    path: ["lostReason"],
    message: "Say why this lead was lost",
  });

export const changeLeadStatusDefinition = {
  name: "leads.change-status",
  access: { kind: "permission", permission: "lead:update" },
  input: changeLeadStatusSchema,
  handler: async (input, ctx) => {
    const user = requireUser(ctx.user);
    const now = ctx.deps.clock.now();
    await withTransaction(async (session) => {
      const lead = await LeadModel.findOne({ _id: input.leadId, ...ownershipScope(user) }).session(session);
      if (!lead) throw new AppError("NOT_FOUND", "Lead not found.");
      const from = lead.status;
      if (!LEAD_TRANSITIONS[from].includes(input.status)) {
        throw new AppError("INVALID_STATE", `A lead that is ${from} can't be moved to ${input.status}.`);
      }
      lead.status = input.status;
      lead.lostReason = input.status === "lost" ? (input.lostReason ?? null) : null;
      await lead.save({ session });
      await LeadActivityModel.create(
        [{ leadId: lead._id, type: "status_changed", actorId: user.id, createdAt: now, data: { from, to: input.status, lostReason: lead.lostReason } }],
        { session },
      );
      await recordAudit(
        { actor: actorOf(user), action: "lead.status_changed", targetType: "lead", targetId: lead._id, meta: ctx.meta, before: { status: from }, after: { status: input.status } },
        session,
      );
    });
    return { status: input.status };
  },
} satisfies GuardDefinition<typeof changeLeadStatusSchema, { status: LeadStatus }>;
