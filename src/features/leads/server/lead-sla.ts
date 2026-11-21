import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";

import { LEAD_ALERT_AFTER_HOURS, LEAD_SLA_HOURS } from "../constants/lead.constants";
import { LeadActivityModel, LeadModel } from "./lead.model";

/** Enough for one 15-minute run; anything left is picked up by the next. */
const MAX_LEADS_PER_RUN = 200;

const ALERT_ROLES: Role[] = ["admin", "super_admin"];

type SlaDeps = Pick<ServerDeps, "env" | "clock" | "email">;

/**
 * LEAD-03: alerts Admins about leads still `new` after 20 hours. Safe to repeat
 * or overlap: each lead is claimed atomically, so it alerts once. If no Admin
 * could be emailed the claim is released and the next run tries again.
 */
export async function runLeadSlaCheck(deps: SlaDeps): Promise<{ alerted: number }> {
  const now = deps.clock.now();
  const admins = await UserModel.find({ role: op({ $in: ALERT_ROLES }), status: "active" }, { email: 1, name: 1 }).lean();
  if (admins.length === 0) return { alerted: 0 };

  // The due time comes from the app clock; 24h due minus 20h leaves a 4h margin.
  const dueBefore = new Date(now.getTime() + (LEAD_SLA_HOURS - LEAD_ALERT_AFTER_HOURS) * HOUR_MS);
  const candidates = await LeadModel.find({ status: "new", slaAlertedAt: null, slaDueAt: op({ $lte: dueBefore }) }, { _id: 1 })
    .sort({ slaDueAt: 1 })
    .limit(MAX_LEADS_PER_RUN)
    .lean();

  let alerted = 0;
  for (const { _id: leadId } of candidates) {
    const claim = await LeadModel.updateOne({ _id: leadId, status: "new", slaAlertedAt: null }, { $set: { slaAlertedAt: now } });
    if (claim.modifiedCount === 0) continue;

    const sends = await Promise.allSettled(
      admins.map((admin) =>
        deps.email.send({
          to: admin.email,
          subject: "A lead is close to missing its 24-hour reply",
          text: [`Hi ${admin.name},`, "", "A lead has been waiting for a first reply for 20 hours:", `${deps.env.appUrl}/admin/leads/${leadId}`].join("\n"),
        }),
      ),
    );
    if (!sends.some((send) => send.status === "fulfilled")) {
      await LeadModel.updateOne({ _id: leadId, slaAlertedAt: now }, { $set: { slaAlertedAt: null } });
      console.error(JSON.stringify({ level: "error", event: "lead.sla_alert_failed", leadId }));
      continue;
    }
    const failedCount = sends.filter((send) => send.status === "rejected").length;
    if (failedCount > 0) console.error(JSON.stringify({ level: "error", event: "lead.sla_alert_partial", leadId, failedCount }));
    await LeadActivityModel.create({ leadId, type: "sla_alert", createdAt: now, data: null });
    await recordAudit({ actor: { type: "system", job: "lead-sla" }, action: "lead.sla_alert", targetType: "lead", targetId: leadId });
    alerted += 1;
  }
  return { alerted };
}

const noInput = z.object({});

export const leadSlaJobDefinition = {
  name: "jobs.lead-sla",
  access: { kind: "job" },
  input: noInput,
  handler: (_input, ctx) => runLeadSlaCheck(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { alerted: number }>;
