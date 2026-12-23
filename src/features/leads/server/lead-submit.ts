import "server-only";

import type { ClientSession } from "mongoose";

import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/record-audit";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { enquiryKindOf, LEAD_DEDUPE_DAYS, LEAD_SLA_HOURS, LEAD_SUBMIT_LIMIT_PER_HOUR, type LeadLevel, type LeadSource } from "../constants/lead.constants";
import { enquirySchema, waitlistSchema, type EnquiryInput, type WaitlistInput } from "../schemas/lead.schema";
import { LeadActivityModel, LeadModel } from "./lead.model";
import { afterSubmission } from "./lead-emails";

const SUBMIT_RATE_LIMIT = { limit: LEAD_SUBMIT_LIMIT_PER_HOUR, windowMs: HOUR_MS };
const MAX_DUPLICATE_RETRIES = 3;

type Submission = {
  source: LeadSource;
  name: string;
  email: string;
  phone: string | null;
  destination: EnquiryInput["destination"];
  level: LeadLevel | null;
  message: string | null;
  marketingConsent: boolean;
  utm: EnquiryInput["utm"];
};

export type SubmitResult = { leadId: string; created: boolean; reopened: boolean };

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function requireHuman(token: string, ctx: GuardContext): Promise<void> {
  const passed = await verifyTurnstile(token, { secret: ctx.deps.env.turnstileSecretKey, ip: ctx.meta.ip });
  if (passed) return;
  const message = "Complete the security check to continue.";
  throw new AppError("VALIDATION_FAILED", message, [{ field: "turnstileToken", code: "captcha_failed", message }]);
}

/**
 * LEAD-02. A repeat within 30 days never changes the stored details or consent,
 * not even empty fields, because this form can't prove the sender owns the
 * email. What they sent is kept on the activity for staff to read.
 */
async function mergeRepeat(leadId: string, input: Submission, now: Date, ctx: GuardContext, session: ClientSession): Promise<boolean> {
  const lead = await LeadModel.findById(leadId).session(session);
  if (!lead) throw new Error("Current lead disappeared");
  lead.lastSubmittedAt = now;
  lead.submissionCount += 1;
  const reopened = lead.status === "lost";
  if (reopened) {
    lead.status = "new";
    lead.lostReason = null;
    lead.slaAlertedAt = null;
    lead.slaDueAt = new Date(now.getTime() + LEAD_SLA_HOURS * HOUR_MS);
  }
  await lead.save({ session });
  await LeadActivityModel.create(
    [
      {
        leadId,
        type: "resubmitted",
        createdAt: now,
        data: {
          source: input.source,
          name: input.name,
          phone: input.phone,
          destination: input.destination,
          level: input.level,
          message: input.message,
          marketingRequested: input.marketingConsent,
          utm: input.utm ?? null,
          reopened,
        },
      },
    ],
    { session },
  );
  await recordAudit({ actor: { type: "guest" }, action: "lead.resubmitted", targetType: "lead", targetId: leadId, meta: ctx.meta, after: { reopened } }, session);
  return reopened;
}

async function createLead(input: Submission, now: Date, ctx: GuardContext, session: ClientSession): Promise<string> {
  // An earlier unsubscribe stays in force on any later lead for this email (LEAD-04).
  const optedOut = await LeadModel.exists({ email: input.email, marketingOptedOutAt: op({ $ne: null }) }).session(session);
  const [lead] = await LeadModel.create(
    [
      {
        source: input.source,
        name: input.name,
        email: input.email,
        currentEmail: input.email,
        phone: input.phone,
        destination: input.destination,
        level: input.level,
        lastMessage: input.message,
        contactConsent: true,
        marketingConsent: input.marketingConsent && !optedOut,
        marketingConsentUpdatedAt: now,
        marketingOptedOutAt: optedOut ? now : null,
        utm: { source: input.utm?.source ?? null, medium: input.utm?.medium ?? null, campaign: input.utm?.campaign ?? null },
        status: "new",
        slaDueAt: new Date(now.getTime() + LEAD_SLA_HOURS * HOUR_MS),
        lastSubmittedAt: now,
      },
    ],
    { session },
  );
  if (!lead) throw new Error("Lead insert returned nothing");
  await LeadActivityModel.create([{ leadId: lead._id, type: "submitted", createdAt: now, data: { source: input.source, message: input.message } }], { session });
  await recordAudit(
    { actor: { type: "guest" }, action: "lead.created", targetType: "lead", targetId: lead._id, meta: ctx.meta, after: { status: "new", source: input.source, destination: input.destination } },
    session,
  );
  return lead._id;
}

/** One current lead per email: merge, or retire an expired one and start afresh. */
async function saveSubmission(input: Submission, ctx: GuardContext): Promise<SubmitResult> {
  const now = ctx.deps.clock.now();
  const cutoff = now.getTime() - LEAD_DEDUPE_DAYS * DAY_MS;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const current = await LeadModel.findOne({ currentEmail: input.email }, { lastSubmittedAt: 1, source: 1, contactConsent: 1 }).session(session).lean();
        // A sample-only lead has no consent or reply clock, so a real request starts a new lead.
        const sampleOnly = current?.source === "ielts_sample" && !current.contactConsent;
        if (current && !sampleOnly && current.lastSubmittedAt.getTime() >= cutoff) {
          const reopened = await mergeRepeat(current._id, input, now, ctx, session);
          return { leadId: current._id, created: false, reopened };
        }
        if (current) await LeadModel.updateOne({ _id: current._id }, { $set: { currentEmail: null } }, { session });
        return { leadId: await createLead(input, now, ctx, session), created: true, reopened: false };
      });
    } catch (error) {
      // Lost the race to create this email's lead: the next try merges into the winner.
      if (!isDuplicateKey(error)) throw error;
      // A duplicate-key message contains the email, and errors are logged: never rethrow it.
      if (attempt >= MAX_DUPLICATE_RETRIES) throw new Error("Lead submission kept conflicting");
    }
  }
}

async function handleSubmission(input: Submission, token: string, ctx: GuardContext): Promise<{ status: "received" }> {
  await requireHuman(token, ctx);
  const result = await saveSubmission(input, ctx);
  // After the response, so timing doesn't reveal whether this email already had a lead.
  const { deps } = ctx;
  ctx.defer(() => afterSubmission({ leadId: result.leadId, source: input.source, kind: enquiryKindOf(input.utm) }, deps));
  return { status: "received" };
}

export const submitLeadDefinition = {
  name: "leads.submit",
  access: { kind: "public" },
  input: enquirySchema,
  rateLimit: SUBMIT_RATE_LIMIT,
  handler: (input: EnquiryInput, ctx) =>
    handleSubmission(
      {
        source: "enquiry",
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        destination: input.destination,
        level: input.level,
        message: input.message,
        marketingConsent: input.marketingConsent,
        utm: input.utm,
      },
      input.turnstileToken,
      ctx,
    ),
} satisfies GuardDefinition<typeof enquirySchema, { status: "received" }>;

export const joinWaitlistDefinition = {
  name: "leads.waitlist",
  access: { kind: "public" },
  input: waitlistSchema,
  rateLimit: SUBMIT_RATE_LIMIT,
  handler: (input: WaitlistInput, ctx) =>
    handleSubmission(
      {
        source: "waitlist",
        name: input.name,
        email: input.email,
        phone: null,
        destination: input.destination,
        level: null,
        message: null,
        marketingConsent: input.marketingConsent,
        utm: input.utm,
      },
      input.turnstileToken,
      ctx,
    ),
} satisfies GuardDefinition<typeof waitlistSchema, { status: "received" }>;
