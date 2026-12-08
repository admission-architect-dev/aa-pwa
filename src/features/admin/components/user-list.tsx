import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { initialsOf } from "@/features/auth/components/portal-account";
import type { AccountStatus } from "@/lib/auth/user.model";
import type { Role } from "@/lib/permissions/roles";

import type { AdminUserRow } from "../server/admin-users";

export const ROLE_WORDS: Readonly<Record<Role, string>> = {
  student: "Student",
  parent: "Parent",
  mentor: "Mentor",
  partner: "Partner",
  content_editor: "Content editor",
  admin: "Admin",
  super_admin: "Super admin",
};

export const ACCOUNT_STATUS_WORDS: Readonly<Record<AccountStatus, string>> = {
  active: "Active",
  pending_verification: "Email not verified",
  pending_profile: "Profile not finished",
  pending_guardian_consent: "Waiting for parent",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

const STATUS_TONES: Readonly<Record<AccountStatus, StatusTone>> = {
  active: "success",
  pending_verification: "warning",
  pending_profile: "warning",
  pending_guardian_consent: "warning",
  suspended: "danger",
  deactivated: "neutral",
};

/** "Student · Active": the role in words and the status pill, as in the users list. */
export function RoleAndStatus({ role, status, under18 = false }: { role: string; status: string; under18?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {ROLE_WORDS[role as Role] ?? role}
      <span aria-hidden="true" className="text-ink-muted">
        ·
      </span>
      <StatusPill tone={STATUS_TONES[status as AccountStatus] ?? "neutral"}>{ACCOUNT_STATUS_WORDS[status as AccountStatus] ?? status}</StatusPill>
      {under18 ? <Under18 /> : null}
    </span>
  );
}

/** Admin-Users: under-18s need a parent's approval (SRD 3.3 step 4), so staff see it at a glance. */
function Under18() {
  return <StatusPill tone="warning">Under 18</StatusPill>;
}

/** The most rows the users search returns (searchUsers limit). */
export const USER_LIST_LIMIT = 100;

const joined = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

function Person({ user }: { user: AdminUserRow }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[0.8125rem] font-bold text-brand">
        {initialsOf(user.name)}
      </span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold break-words text-ink">{user.name}</span>
          {user.under18 ? <Under18 /> : null}
        </span>
        <span className="block text-sm break-all text-ink-muted">{user.email}</span>
        {user.parentNames.length > 0 ? <span className="block text-sm break-words text-ink-muted">Parent: {user.parentNames.join(", ")}</span> : null}
      </span>
    </span>
  );
}

/** Users (Admin-Users): a table from 640 px, cards on phones. */
export function AdminUserList({ users }: { users: readonly AdminUserRow[] }) {
  if (users.length === 0) return <EmptyState title="No accounts match." description="Try another name, email, role or status." />;
  return (
    <section aria-label="Accounts" className="rounded-card border border-line bg-surface">
      <p className="border-b border-line px-4 py-3 text-sm text-ink-muted">
        Showing {users.length} {users.length === 1 ? "person" : "people"}
        {users.length >= USER_LIST_LIMIT ? ": the newest 100; search to narrow it" : ""}
      </p>
      <table className="hidden w-full text-left text-sm sm:table">
        <thead>
          <tr className="border-b border-line text-ink-muted">
            <th scope="col" className="px-4 py-3 font-semibold">Person</th>
            <th scope="col" className="px-3 py-3 font-semibold">Role</th>
            <th scope="col" className="px-3 py-3 font-semibold">Status</th>
            <th scope="col" className="px-3 py-3 font-semibold">Joined</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3"><Person user={user} /></td>
              <td className="px-3 py-3">{ROLE_WORDS[user.role] ?? user.role}</td>
              <td className="px-3 py-3"><StatusPill tone={STATUS_TONES[user.status] ?? "neutral"}>{ACCOUNT_STATUS_WORDS[user.status] ?? user.status}</StatusPill></td>
              <td className="px-3 py-3 whitespace-nowrap">{joined(user.createdAt)}</td>
              <td className="px-4 py-3 text-right">
                <Link href={`/admin/users/${user.id}`} className="inline-flex min-h-11 items-center font-semibold text-link underline">
                  Open<span className="sr-only"> {user.name}</span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-line sm:hidden">
        {users.map((user) => (
          <li key={user.id}>
            <Link href={`/admin/users/${user.id}`} className="flex flex-col gap-2 px-4 py-3 no-underline hover:bg-canvas">
              <Person user={user} />
              <span className="flex flex-wrap items-center gap-2 pl-12 text-sm text-ink">
                {ROLE_WORDS[user.role] ?? user.role}
                <StatusPill tone={STATUS_TONES[user.status] ?? "neutral"}>{ACCOUNT_STATUS_WORDS[user.status] ?? user.status}</StatusPill>
                <span className="text-ink-muted">Joined {joined(user.createdAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
