import "server-only";

import { CONTACT, EMAIL_SIGNATURE } from "@/config/contact";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { ENQUIRY_KIND_LABELS, type EnquiryKind, LEAD_ADMIN_ROLES, LEAD_ALERT_GAP_HOURS, type LeadSource } from "../constants/lead.constants";
import { unsubscribeUrl } from "./lead-consent";
import { LeadModel } from "./lead.model";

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
      replyTo: CONTACT.email,
      subject: lead.source === "waitlist" ? "You're on The Admission Architect waitlist" : "We've received your enquiry",
      text: [
        `Hi ${lead.name},`,
        "",
        lead.source === "waitlist"
          ? "Thanks for joining The Admission Architect waitlist. We'll be in touch as soon as we're ready for you."
          : "Thanks for contacting The Admission Architect. A counsellor will reply within 24 hours.",
        "",
        "If this wasn't you, you can ignore this email.",
        ...(lead.marketingConsent ? ["", `Stop marketing emails: ${unsubscribeUrl(lead._id, deps.env)}`] : []),
        "",
        ...EMAIL_SIGNATURE,
      ].join("\n"),
    });
  } catch (error) {
    await LeadModel.updateOne({ _id: leadId, confirmationSentAt: now }, { $set: { confirmationSentAt: lead.confirmationSentAt } });
    logFailure("lead.confirmation_failed", leadId, error);
  }
}

type Submitted = { leadId: string; source: LeadSource; kind: EnquiryKind };

const addressKey = (email: string) => email.trim().toLowerCase();

/** Everyone to tell about a new message, once per address, each with a link they can open. */
async function alertRecipients(leadId: string, appUrl: string): Promise<Map<string, { to: string; link: string }>> {
  const adminLink = `${appUrl}/admin/leads/${leadId}`;
  const recipients = new Map<string, { to: string; link: string }>([[addressKey(CONTACT.email), { to: CONTACT.email, link: adminLink }]]);
  const lead = await LeadModel.findById(leadId, { ownerId: 1 }).lean();
  const staff = await UserModel.find(
    { status: "active", $or: [{ role: op({ $in: LEAD_ADMIN_ROLES }) }, ...(lead?.ownerId ? [{ _id: lead.ownerId, role: "mentor" as const }] : [])] },
    { email: 1, role: 1 },
  )
    .sort({ _id: 1 })
    .lean();
  for (const person of staff) {
    const key = addressKey(person.email);
    if (!recipients.has(key)) recipients.set(key, { to: person.email, link: person.role === "mentor" ? `${appUrl}/mentor/leads/${leadId}` : adminLink });
  }
  return recipients;
}

/**
 * Tells info@, every active Admin and Super Admin and the assigned person about a new or repeat
 * message, at most once an hour per enquiry (owner decision, 24 Dec 2026). The email never
 * repeats the person's details. The claim is atomic, and is released if nobody could be emailed.
 */
export async function alertTeam({ leadId, source, kind }: Submitted, deps: EmailDeps): Promise<void> {
  const now = deps.clock.now();
  const cutoff = new Date(now.getTime() - LEAD_ALERT_GAP_HOURS * HOUR_MS);
  const claimed = await LeadModel.findOneAndUpdate(
    { _id: leadId, $or: [{ teamAlertedAt: null }, { teamAlertedAt: op({ $lte: cutoff }) }] },
    { $set: { teamAlertedAt: now } },
    { returnDocument: "before", lean: true },
  );
  if (!claimed) return;
  let sent = 0;
  let failedCount = 0;
  try {
    const waitlist = source === "waitlist";
    // One after another, info@ first: sent together, the provider's per-second limit could drop some.
    for (const { to, link } of (await alertRecipients(leadId, deps.env.appUrl)).values()) {
      try {
        await deps.email.send({
          to,
          subject: waitlist ? "New waitlist sign-up" : "New enquiry from the website",
          text: [`Source: ${waitlist ? "Waitlist" : `Enquiry form (${ENQUIRY_KIND_LABELS[kind]})`}`, "", "Open it here:", link].join("\n"),
        });
        sent += 1;
      } catch {
        failedCount += 1;
      }
    }
  } finally {
    if (sent === 0) await LeadModel.updateOne({ _id: leadId, teamAlertedAt: now }, { $set: { teamAlertedAt: claimed.teamAlertedAt ?? null } });
  }
  if (failedCount > 0) console.error(JSON.stringify({ level: "error", event: "lead.team_alert_failed", leadId, sent, failedCount }));
}

/** Tells the person an Admin just gave this enquiry to. */
export async function notifyAssignee(leadId: string, assigneeId: string, deps: EmailDeps): Promise<void> {
  try {
    const person = await UserModel.findOne({ _id: assigneeId, status: "active" }, { email: 1, name: 1, role: 1 }).lean();
    if (!person) return;
    await deps.email.send({
      to: person.email,
      subject: "An enquiry has been assigned to you",
      text: [
        `Hi ${person.name},`,
        "",
        "An enquiry has been assigned to you. Please open it and reply as soon as you can:",
        `${deps.env.appUrl}/${person.role === "mentor" ? "mentor" : "admin"}/leads/${leadId}`,
      ].join("\n"),
    });
  } catch (error) {
    logFailure("lead.assignee_email_failed", leadId, error);
  }
}

/** After the response: tell the team, then confirm to the sender. One failure never blocks the other. */
export async function afterSubmission(submitted: Submitted, deps: EmailDeps): Promise<void> {
  try {
    await alertTeam(submitted, deps);
  } catch (error) {
    logFailure("lead.team_alert_failed", submitted.leadId, error);
  }
  try {
    await sendLeadConfirmation(submitted.leadId, deps);
  } catch (error) {
    logFailure("lead.confirmation_failed", submitted.leadId, error);
  }
}
