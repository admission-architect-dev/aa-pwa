import "server-only";

import { recordAudit } from "@/lib/audit/record-audit";
import { op } from "@/lib/db/connect";
import type { Clock } from "@/lib/time/clock";

import type { LeadStatus } from "../constants/lead.constants";
import { LeadActivityModel, LeadModel } from "./lead.model";

const OPEN_STATUSES: LeadStatus[] = ["new", "contacted", "qualified"];

/**
 * LEAD-05: once a student's email is verified, their newest open lead becomes
 * `converted` and links to the account, keeping its original UTM. Failures are
 * logged and never block the account flow that called this.
 */
export async function convertLeadForVerifiedUser(user: { id: string; email: string }, deps: { clock: Clock }): Promise<void> {
  try {
    const now = deps.clock.now();
    const lead = await LeadModel.findOneAndUpdate(
      { email: user.email.toLowerCase(), status: op({ $in: OPEN_STATUSES }) },
      { $set: { status: "converted", userId: user.id } },
      { sort: { createdAt: -1 }, returnDocument: "before", lean: true },
    );
    if (!lead) return;
    await LeadActivityModel.create({ leadId: lead._id, type: "converted", createdAt: now, data: { from: lead.status, to: "converted" } });
    await recordAudit({
      actor: { type: "system", job: "lead-conversion" },
      action: "lead.converted",
      targetType: "lead",
      targetId: lead._id,
      before: { status: lead.status },
      after: { status: "converted", userId: user.id },
    });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "lead.conversion_failed", userId: user.id, error: error instanceof Error ? error.message : String(error) }));
  }
}
