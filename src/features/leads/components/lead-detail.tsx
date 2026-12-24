import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { PageHeader } from "@/components/layout/page-header";
import { AppError } from "@/lib/errors/app-error";
import { getServerDeps } from "@/lib/server-deps";

import { ENQUIRY_KIND_LABELS, type LeadActivityType } from "../constants/lead.constants";
import { listAssignees } from "../server/lead-assignment";
import { getLeadFor, type LeadActivityView, type LeadDetail } from "../server/lead-staff";
import { LeadAssignForm } from "./lead-assign-form";
import { requireLeadStaff } from "./lead-inbox";
import { formatLeadDate, LeadStatusBadge, leadLevelLabel, leadSourceLabel } from "./lead-labels";
import { LeadStatusForm } from "./lead-status-form";

const ACTIVITY_LABELS: Record<LeadActivityType, string> = {
  submitted: "Submitted",
  resubmitted: "Submitted again",
  reopened: "Reopened",
  status_changed: "Status changed",
  sla_alert: "Overdue alert sent",
  sample_completed: "Finished the free IELTS sample",
  unsubscribed: "Unsubscribed from marketing",
  converted: "Became a student account",
  assigned: "Assigned",
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function ActivityItem({ activity }: { activity: LeadActivityView }) {
  const data = activity.data ?? {};
  const message = text(data.message);
  const from = text(data.from);
  const to = text(data.to);
  const reason = text(data.lostReason);
  // A repeat isn't verified, so what it claimed is shown here rather than replacing the record.
  const claimed = activity.type === "resubmitted" ? [text(data.name), text(data.phone), text(data.destination), leadLevelLabel(text(data.level))].filter(Boolean).join(" · ") : null;
  return (
    <li className="px-4 py-3">
      <p className="text-sm font-semibold">
        {ACTIVITY_LABELS[activity.type]}
        {activity.assignment ? <span className="font-normal"> ({activity.assignment.from ?? "Unassigned"} → {activity.assignment.to ?? "Unassigned"})</span> : null}
        {from && to ? <span className="font-normal capitalize"> ({from} → {to})</span> : null}
      </p>
      <p className="text-xs text-ink-muted">{formatLeadDate(activity.createdAt)}</p>
      {claimed ? <p className="mt-1 text-sm text-ink-muted">Sent as: {claimed}</p> : null}
      {message ? <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message}</p> : null}
      {reason ? <p className="mt-1 text-sm">Reason: {reason}</p> : null}
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{label}</dt>
      <dd className="mt-0.5 break-words">{value ?? "Not given"}</dd>
    </div>
  );
}

/** One lead with its history. Other people's leads answer 404 (RBAC-02). */
export async function LeadDetailView({ basePath, params }: { basePath: string; params: Promise<{ id: string }> }) {
  const user = await requireLeadStaff();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  let detail: LeadDetail;
  try {
    detail = await getLeadFor(user, id.data, getServerDeps().clock.now());
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { lead, activities } = detail;
  const utm = [lead.utm.source, lead.utm.medium, lead.utm.campaign].filter(Boolean).join(" / ");

  // Only Admins assign, and a sample isn't an enquiry anyone may follow up.
  const canAssign = user.permissions.has("lead:assign") && lead.enquiryKind !== null;
  const assignees = canAssign && lead.enquiryKind ? await listAssignees(user.id, lead.enquiryKind) : [];

  return (
    <>
      <Link href={basePath} className="mb-2 inline-flex min-h-11 items-center text-sm font-bold text-link underline-offset-2 hover:underline">
        Back to leads
      </Link>
      <PageHeader title={lead.name} description={lead.email} actions={<LeadStatusBadge status={lead.status} />} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-6">
          <dl className="grid gap-4 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
            <Fact label="Phone" value={lead.phone} />
            <Fact label="Destination" value={lead.destination} />
            <Fact label="Level" value={leadLevelLabel(lead.level)} />
            <Fact label="Source" value={leadSourceLabel(lead.source)} />
            {lead.enquiryKind ? <Fact label="About" value={ENQUIRY_KIND_LABELS[lead.enquiryKind]} /> : null}
            <Fact label="Reply due" value={formatLeadDate(lead.slaDueAt)} />
            <Fact label="Marketing emails" value={lead.marketingConsent ? "Yes" : "No"} />
            <Fact label="Campaign" value={utm || null} />
            <Fact label="Submissions" value={String(lead.submissionCount)} />
          </dl>
          {lead.isOverdue ? <p className="font-semibold text-danger">This lead is past its 24-hour reply time.</p> : null}
          <section aria-labelledby="lead-history">
            <h2 id="lead-history" className="mb-2 text-lg font-semibold">
              History
            </h2>
            {activities.length === 0 ? (
              <p className="rounded-card border border-line bg-surface px-4 py-3 text-ink-muted">No history yet.</p>
            ) : (
              <ol className="divide-y divide-line rounded-card border border-line bg-surface">
                {activities.map((activity) => (
                  <ActivityItem key={activity.id} activity={activity} />
                ))}
              </ol>
            )}
          </section>
        </div>
        <aside className="flex h-fit flex-col gap-6">
          {canAssign ? (
            <section aria-labelledby="lead-assign" className="rounded-card border border-line bg-surface p-4">
              <h2 id="lead-assign" className="mb-3 text-lg font-semibold">
                Assigned to
              </h2>
              <LeadAssignForm key={lead.ownerId ?? "none"} leadId={lead.id} ownerId={lead.ownerId} ownerName={lead.ownerName} assignees={assignees} />
            </section>
          ) : null}
          <section aria-labelledby="lead-status" className="rounded-card border border-line bg-surface p-4">
            <h2 id="lead-status" className="mb-3 text-lg font-semibold">
              Status
            </h2>
            <LeadStatusForm leadId={lead.id} status={lead.status} />
          </section>
        </aside>
      </div>
    </>
  );
}
