import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { AppEnvConfig } from "@/config/env";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";

import { type Lead, LeadActivityModel, LeadModel } from "./lead.model";

const TOKEN_PURPOSE = "lead-unsubscribe:v1:";
const EXPORT_ROLES: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);
const INVALID_LINK = "This unsubscribe link isn't valid.";

function signature(leadId: string, env: Pick<AppEnvConfig, "authSecret" | "appEnv">): string {
  return createHmac("sha256", appSecretFor(env)).update(`${TOKEN_PURPOSE}${leadId}`).digest("base64url");
}

/** LEAD-04: a signed link token, so unsubscribing needs no sign-in and can't be forged. */
export function unsubscribeToken(leadId: string, env: Pick<AppEnvConfig, "authSecret" | "appEnv">): string {
  return `${leadId}.${signature(leadId, env)}`;
}

export function unsubscribeUrl(leadId: string, env: Pick<AppEnvConfig, "authSecret" | "appUrl" | "appEnv">): string {
  return `${env.appUrl}/unsubscribe?token=${encodeURIComponent(unsubscribeToken(leadId, env))}`;
}

/** RFC 8058 one-click headers that every marketing email must carry (LEAD-04). */
export function marketingEmailHeaders(leadId: string, env: Pick<AppEnvConfig, "authSecret" | "appUrl" | "appEnv">): Record<string, string> {
  const url = `${env.appUrl}/api/v1/leads/unsubscribe?token=${encodeURIComponent(unsubscribeToken(leadId, env))}`;
  return { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

function leadIdFromToken(token: string, env: Pick<AppEnvConfig, "authSecret" | "appEnv">): string | null {
  const [leadId, given, extra] = token.split(".");
  if (!leadId || !given || extra !== undefined || !z.uuid().safeParse(leadId).success) return null;
  const expected = Buffer.from(signature(leadId, env));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? leadId : null;
}

const unsubscribeSchema = z.object({ token: z.string().trim().min(10).max(200) });

export const unsubscribeLeadDefinition = {
  name: "leads.unsubscribe",
  access: { kind: "public" },
  input: unsubscribeSchema,
  // No per-IP limit: mail providers send one-click requests from shared IPs. A bad token
  // is refused before any query, and repeating a valid one changes nothing.
  handler: async (input, ctx) => {
    const leadId = leadIdFromToken(input.token, ctx.deps.env);
    const lead = leadId ? await LeadModel.findById(leadId, { email: 1 }).lean() : null;
    if (!lead) throw new AppError("VALIDATION_FAILED", INVALID_LINK, [{ field: "token", code: "invalid_token", message: INVALID_LINK }]);
    const now = ctx.deps.clock.now();
    // Every lead for this address, so an older record can't bring them back into a campaign.
    const changed = await LeadModel.updateMany(
      { email: lead.email, marketingOptedOutAt: null },
      { $set: { marketingConsent: false, marketingOptedOutAt: now, marketingConsentUpdatedAt: now } },
    );
    if (changed.modifiedCount > 0) {
      await LeadActivityModel.create({ leadId: lead._id, type: "unsubscribed", createdAt: now, data: null });
      await recordAudit({ actor: { type: "guest" }, action: "lead.unsubscribed", targetType: "lead", targetId: lead._id, meta: ctx.meta });
    }
    return { status: "unsubscribed" as const };
  },
} satisfies GuardDefinition<typeof unsubscribeSchema, { status: "unsubscribed" }>;

export type LeadExportRow = Pick<Lead, "name" | "email" | "destination" | "level" | "source"> & { leadId: string; campaign: string | null };

/** People who may receive marketing: one row per email (its current lead). */
export async function* marketingAudience(): AsyncIterable<LeadExportRow> {
  const cursor = LeadModel.find({ marketingConsent: true, marketingOptedOutAt: null, currentEmail: op({ $ne: null }) })
    .sort({ _id: 1 })
    .lean()
    .cursor();
  for await (const lead of cursor) {
    yield { leadId: lead._id, name: lead.name, email: lead.email, destination: lead.destination, level: lead.level, source: lead.source, campaign: lead.utm.campaign };
  }
}

/**
 * One CSV cell. A leading =, +, -, @, tab or return is neutralised so spreadsheets
 * can't run it as a formula, and every value is quoted so a semicolon-separated
 * locale can't split a formula out into its own cell.
 */
export function csvCell(value: string | null): string {
  if (value === null) return "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

const noInput = z.object({});

export const exportLeadsDefinition = {
  name: "leads.export",
  access: { kind: "permission", permission: "lead:read" },
  input: noInput,
  rateLimit: { limit: 10, windowMs: 60 * 60 * 1000 },
  handler: async (_input, ctx) => {
    const user = ctx.user;
    if (!user || !EXPORT_ROLES.has(user.role)) throw new AppError("FORBIDDEN", "You don't have access to this.");
    const lines = ["name,email,destination,level,source,campaign,unsubscribe_url"];
    for await (const row of marketingAudience()) {
      lines.push([row.name, row.email, row.destination, row.level, row.source, row.campaign, unsubscribeUrl(row.leadId, ctx.deps.env)].map(csvCell).join(","));
    }
    const count = lines.length - 1;
    await recordAudit({ actor: actorOf(user), action: "lead.exported", targetType: "lead", meta: ctx.meta, after: { count } });
    return { csv: `${lines.join("\r\n")}\r\n`, count };
  },
} satisfies GuardDefinition<typeof noInput, { csv: string; count: number }>;
