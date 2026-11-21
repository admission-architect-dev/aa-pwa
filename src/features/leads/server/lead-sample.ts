import "server-only";

import { recordAudit } from "@/lib/audit/record-audit";
import { op, withTransaction } from "@/lib/db/connect";
import type { Clock } from "@/lib/time/clock";

import { type LeadUtm, LeadActivityModel, LeadModel } from "./lead.model";

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function noteOnLead(leadId: string, now: Date) {
  await LeadActivityModel.create({ leadId, type: "sample_completed", createdAt: now, data: { source: "ielts_sample" } });
}

/**
 * MOCK-13: records that a student finished the free IELTS sample. An existing
 * lead keeps its source, UTM and consent (LEAD-05) and only gains a note. A new
 * one is already converted and has no contact or marketing consent, because
 * taking a sample isn't permission to be contacted. Failures are logged and never
 * block the student from seeing their answers.
 */
export async function recordSampleLead(user: { id: string; name: string; email: string }, utm: LeadUtm, deps: { clock: Clock }): Promise<void> {
  const email = user.email.trim().toLowerCase();
  const now = deps.clock.now();
  try {
    const current = await LeadModel.findOne({ currentEmail: email }, { _id: 1 }).lean();
    if (current) {
      await noteOnLead(current._id, now);
      return;
    }
    await withTransaction(async (session) => {
      const optedOut = await LeadModel.exists({ email, marketingOptedOutAt: op({ $ne: null }) }).session(session);
      const [lead] = await LeadModel.create(
        [
          {
            source: "ielts_sample",
            name: user.name,
            email,
            currentEmail: email,
            destination: "Other",
            contactConsent: false,
            marketingConsent: false,
            marketingConsentUpdatedAt: now,
            marketingOptedOutAt: optedOut ? now : null,
            utm,
            status: "converted",
            userId: user.id,
            slaDueAt: now,
            lastSubmittedAt: now,
          },
        ],
        { session },
      );
      if (!lead) throw new Error("Lead insert returned nothing");
      await LeadActivityModel.create([{ leadId: lead._id, type: "sample_completed", createdAt: now, data: { source: "ielts_sample" } }], { session });
      await recordAudit(
        { actor: { type: "system", job: "ielts-sample" }, action: "lead.created", targetType: "lead", targetId: lead._id, after: { status: "converted", source: "ielts_sample", userId: user.id } },
        session,
      );
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      const winner = await LeadModel.findOne({ currentEmail: email }, { _id: 1 }).lean().catch(() => null);
      if (winner) await noteOnLead(winner._id, now).catch(() => undefined);
      return;
    }
    // Never log the raw error: a database message can contain the email.
    console.error(JSON.stringify({ level: "error", event: "lead.sample_record_failed", userId: user.id }));
  }
}
