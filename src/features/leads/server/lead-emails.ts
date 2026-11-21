import "server-only";

import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import { assignNextMentor } from "./lead-assignment";
import { unsubscribeUrl } from "./lead-consent";
import { type Lead, LeadModel } from "./lead.model";

type EmailDeps = Pick<ServerDeps, "env" | "clock" | "email">;

/** Failures are logged by lead id only: never an email address or message. */
function logFailure(event: string, leadId: string, error: unknown): void {
  console.error(JSON.stringify({ level: "error", event, leadId, error: error instanceof Error ? error.message : String(error) }));
}

/**
 * Confirmation to the person who submitted, at most once per 24 hours, so the
 * form can't be used to flood someone else's inbox. The claim is atomic, and is
 * released if sending fails so the next submission can try again.
 */
export async function sendLeadConfirmation(leadId: string, deps: EmailDeps): Promise<void> {
  const now = deps.clock.now();
  const cutoff = new Date(now.getTime() - DAY_MS);
  const lead = await LeadModel.findOneAndUpdate(
    { _id: leadId, $or: [{ confirmationSentAt: null }, { confirmationSentAt: op({ $lte: cutoff }) }] },
    { $set: { confirmationSentAt: now } },
    { returnDocument: "before", lean: true },
  );
  if (!lead) return;
  try {
    await deps.email.send({
      to: lead.email,
      subject: lead.source === "waitlist" ? "You're on the Admission Architect waitlist" : "We've received your enquiry",
      text: [
        `Hi ${lead.name},`,
        "",
        lead.source === "waitlist"
          ? "Thanks for joining the Admission Architect waitlist. We'll be in touch as soon as we're ready for you."
          : "Thanks for contacting Admission Architect. A counsellor will reply within 24 hours.",
        "",
        "If this wasn't you, you can ignore this email.",
        ...(lead.marketingConsent ? ["", `Stop marketing emails: ${unsubscribeUrl(lead._id, deps.env)}`] : []),
      ].join("\n"),
    });
  } catch (error) {
    await LeadModel.updateOne({ _id: leadId, confirmationSentAt: now }, { $set: { confirmationSentAt: lead.confirmationSentAt } });
    logFailure("lead.confirmation_failed", leadId, error);
  }
}

/** Tells the assigned Mentor. The email links to the inbox rather than repeating the person's details. */
export async function notifyLeadOwner(lead: Pick<Lead, "_id" | "ownerId">, deps: EmailDeps): Promise<void> {
  if (!lead.ownerId) return;
  const owner = await UserModel.findOne({ _id: lead.ownerId, status: "active" }, { email: 1, name: 1 }).lean();
  if (!owner) return;
  await deps.email.send({
    to: owner.email,
    subject: "New lead assigned to you",
    text: [`Hi ${owner.name},`, "", "A new lead has been assigned to you. Please reply within 24 hours:", `${deps.env.appUrl}/mentor/leads/${lead._id}`].join("\n"),
  });
}

/** After the response: assign a new lead, tell its owner, confirm to the sender. One failure never blocks the rest. */
export async function afterSubmission(result: { leadId: string; created: boolean; reopened: boolean }, deps: EmailDeps): Promise<void> {
  if (result.created) {
    try {
      const ownerId = await assignNextMentor();
      if (ownerId) {
        await LeadModel.updateOne({ _id: result.leadId, ownerId: null }, { $set: { ownerId } });
        await notifyLeadOwner({ _id: result.leadId, ownerId }, deps);
      }
    } catch (error) {
      logFailure("lead.assignment_failed", result.leadId, error);
    }
  }
  if (result.reopened) {
    // A lost lead came back with a fresh 24-hour promise: its owner needs to know.
    try {
      const lead = await LeadModel.findById(result.leadId, { ownerId: 1 }).lean();
      if (lead) await notifyLeadOwner(lead, deps);
    } catch (error) {
      logFailure("lead.reopen_notify_failed", result.leadId, error);
    }
  }
  try {
    await sendLeadConfirmation(result.leadId, deps);
  } catch (error) {
    logFailure("lead.confirmation_failed", result.leadId, error);
  }
}
