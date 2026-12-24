import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import clsx from "clsx";

import { EmptyState } from "@/components/feedback/empty-state";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";
import { getServerDeps } from "@/lib/server-deps";

import { ENQUIRY_KIND_LABELS, LEAD_SOURCES, LEAD_STATUSES } from "../constants/lead.constants";
import { listLeadsFor, listLeadsSchema, type LeadStaffView } from "../server/lead-staff";
import { formatLeadDate, LeadStatusBadge, leadLevelLabel, leadSourceLabel } from "./lead-labels";

const SEE_EXPORT: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);

type SearchParams = Record<string, string | string[] | undefined>;

/** Server-side check for lead pages. Layouts alone never protect data (RBAC-01). */
export async function requireLeadStaff(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.has("lead:read")) notFound();
  return user;
}

function inboxHref(basePath: string, params: { status?: string; source?: string; cursor?: string }): string {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.source) query.set("source", params.source);
  if (params.cursor) query.set("cursor", params.cursor);
  const text = query.toString();
  return text ? `${basePath}?${text}` : basePath;
}

function FilterLink({ href, active, label, capitalize = false }: { href: string; active: boolean; label: string; capitalize?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={clsx(
        "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold no-underline",
        capitalize && "capitalize",
        active ? "bg-brand-soft text-brand-strong" : "text-ink-muted hover:bg-canvas hover:text-ink",
      )}
    >
      {label}
    </Link>
  );
}

function LeadRow({ lead, basePath, showOwner }: { lead: LeadStaffView; basePath: string; showOwner: boolean }) {
  return (
    <li>
      <Link href={`${basePath}/${lead.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
        <span className="min-w-0">
          <span className="block font-semibold">{lead.name}</span>
          <span className="block text-sm text-ink-muted [overflow-wrap:anywhere]">
            {lead.email} · {lead.destination}
            {lead.level ? ` · ${leadLevelLabel(lead.level)}` : ""} · {leadSourceLabel(lead.source)}
          </span>
          {lead.enquiryKind ? (
            <span className="block text-sm">
              {ENQUIRY_KIND_LABELS[lead.enquiryKind]}
              {showOwner ? " · " : null}
              {showOwner ? lead.ownerName ? `Assigned to ${lead.ownerName}` : <span className="font-semibold">Unassigned</span> : null}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-3 text-sm text-ink-muted">
          {lead.isOverdue ? <span className="font-semibold text-danger">Overdue</span> : null}
          <span>{formatLeadDate(lead.createdAt)}</span>
          <LeadStatusBadge status={lead.status} />
        </span>
      </Link>
    </li>
  );
}

/** LEAD inbox shared by Admins (all leads) and Mentors (assigned leads). */
export async function LeadInbox({ basePath, searchParams }: { basePath: string; searchParams: Promise<SearchParams> }) {
  const user = await requireLeadStaff();
  const raw = await searchParams;
  const one = (key: string) => (typeof raw[key] === "string" ? raw[key] : undefined);
  const parsed = listLeadsSchema.safeParse({ status: one("status"), source: one("source"), cursor: one("cursor") });
  const query = parsed.success ? parsed.data : listLeadsSchema.parse({});
  let page;
  try {
    page = await listLeadsFor(user, query, getServerDeps().clock.now());
  } catch (error) {
    // A tampered page cursor: go back to the first page. Anything else is a real failure.
    if (error instanceof AppError && error.code === "VALIDATION_FAILED") redirect(basePath);
    throw error;
  }

  return (
    <div className="mt-6 flex flex-col gap-4">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-1">
        <FilterLink href={inboxHref(basePath, { source: query.source })} active={!query.status} label="All" />
        {LEAD_STATUSES.map((status) => (
          <FilterLink key={status} href={inboxHref(basePath, { status, source: query.source })} active={query.status === status} label={status} capitalize />
        ))}
      </nav>
      <nav aria-label="Filter by source" className="flex flex-wrap gap-1">
        <FilterLink href={inboxHref(basePath, { status: query.status })} active={!query.source} label="All sources" />
        {LEAD_SOURCES.map((source) => (
          <FilterLink key={source} href={inboxHref(basePath, { status: query.status, source })} active={query.source === source} label={leadSourceLabel(source)} />
        ))}
      </nav>
      {page.items.length === 0 ? (
        <EmptyState title="No leads here" description="New enquiries and waitlist sign-ups will appear in this list." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
          {page.items.map((lead) => (
            <LeadRow key={lead.id} lead={lead} basePath={basePath} showOwner={user.permissions.has("lead:assign")} />
          ))}
        </ul>
      )}
      {SEE_EXPORT.has(user.role) ? (
        <a href="/api/v1/admin/leads/export" className="inline-flex min-h-11 items-center self-start text-sm font-semibold">
          Download marketing list (CSV)
        </a>
      ) : null}
      {page.nextCursor ? (
        <Link href={inboxHref(basePath, { status: query.status, source: query.source, cursor: page.nextCursor })} className="inline-flex min-h-11 items-center self-start text-sm font-semibold">
          Older leads
        </Link>
      ) : null}
    </div>
  );
}
