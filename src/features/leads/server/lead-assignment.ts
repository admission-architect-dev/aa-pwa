import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { type MentorJob, UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";

import { type EnquiryKind, LEAD_ADMIN_ROLES } from "../constants/lead.constants";
import { notifyAssignee } from "./lead-emails";
import { LeadActivityModel, LeadModel } from "./lead.model";

/** Who an enquiry can go to: active admins, and active mentors with at least one job ticked. */
const assignable = () => ({
  status: "active" as const,
  $or: [{ role: op({ $in: LEAD_ADMIN_ROLES }) }, { role: "mentor" as const, "mentorJobs.0": op({ $exists: true }) }],
});

const JOB_FOR: Record<EnquiryKind, MentorJob> = { internship: "internship_mentor", study_abroad: "counsellor" };

function jobLabel(role: Role, jobs: readonly MentorJob[]): string {
  if (role === "super_admin") return "Super Admin";
  if (role === "admin") return "Admin";
  if (jobs.length > 1) return "Counsellor and internship mentor";
  return jobs[0] === "counsellor" ? "Counsellor" : "Internship mentor";
}

export type Assignee = { id: string; name: string; job: string; isMe: boolean; matches: boolean };

/** The "Assign to" list: the viewer first, then mentors whose job fits the enquiry, then everyone else. */
export async function listAssignees(viewerId: string, kind: EnquiryKind): Promise<Assignee[]> {
  const people = await UserModel.find(assignable(), { name: 1, role: 1, mentorJobs: 1 }).sort({ name: 1, _id: 1 }).lean();
  const rank = (person: Assignee) => (person.isMe ? 0 : person.matches ? 1 : 2);
  return people
    .map((person) => {
      const jobs = person.role === "mentor" ? (person.mentorJobs ?? []) : [];
      return { id: person._id, name: person.name, job: jobLabel(person.role, jobs), isMe: person._id === viewerId, matches: jobs.includes(JOB_FOR[kind]) };
    })
    .sort((a, b) => rank(a) - rank(b));
}

const assignSchema = z.object({
  leadId: z.uuid(),
  /** Null takes the enquiry back to "Unassigned". */
  assigneeId: z.string().trim().min(1).max(64).nullable(),
});

/** An Admin gives an enquiry to someone, changes the person, or unassigns it. */
export const assignLeadDefinition = {
  name: "leads.assign",
  access: { kind: "permission", permission: "lead:assign" },
  input: assignSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const { leadId, assigneeId } = input;
    const now = ctx.deps.clock.now();
    const changed = await withTransaction(async (session) => {
      const lead = await LeadModel.findById(leadId).session(session);
      if (!lead) throw new AppError("NOT_FOUND", "Lead not found.");
      if (lead.source === "ielts_sample") throw new AppError("BUSINESS_RULE_VIOLATION", "This is a finished IELTS sample, not an enquiry, so it can't be assigned.");
      const from = lead.ownerId;
      if (from === assigneeId) return false;
      if (assigneeId !== null && !(await UserModel.exists({ _id: assigneeId, ...assignable() }).session(session))) {
        throw new AppError("BUSINESS_RULE_VIOLATION", "This person can't be given enquiries. Choose someone from the list.");
      }
      lead.ownerId = assigneeId;
      await lead.save({ session });
      await LeadActivityModel.create([{ leadId, type: "assigned", actorId: user.id, createdAt: now, data: { fromId: from, toId: assigneeId } }], { session });
      await recordAudit(
        { actor: actorOf(user), action: "lead.assigned", targetType: "lead", targetId: leadId, meta: ctx.meta, before: { ownerId: from }, after: { ownerId: assigneeId } },
        session,
      );
      return true;
    });
    if (changed && assigneeId !== null) {
      const { deps } = ctx;
      ctx.defer(() => notifyAssignee(leadId, assigneeId, deps));
    }
    return { ownerId: assigneeId };
  },
} satisfies GuardDefinition<typeof assignSchema, { ownerId: string | null }>;
