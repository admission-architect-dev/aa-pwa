import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { inputClassName } from "@/components/forms/field-styles";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { searchUsers } from "@/features/admin/server/admin-users";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Users", description: "Manage student, mentor, partner and staff accounts." };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Users({ searchParams }: Props) {
  await requirePermission("user:read");
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? params[key] : "");
  const users = await searchUsers({ q: text("q"), role: text("role"), status: text("status") });
  return (
    <>
      <form className="mt-6 flex flex-wrap items-end gap-2" role="search">
        <input name="q" defaultValue={text("q")} placeholder="Name or email" aria-label="Search by name or email" className={`${inputClassName()} w-72`} />
        <select name="role" defaultValue={text("role")} aria-label="Role" className={`${inputClassName()} w-44`}>
          <option value="">Any role</option>
          {["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"].map((role) => <option key={role} value={role}>{role.replace("_", " ")}</option>)}
        </select>
        <select name="status" defaultValue={text("status")} aria-label="Status" className={`${inputClassName()} w-48`}>
          <option value="">Any status</option>
          {["active", "pending_verification", "pending_profile", "pending_guardian_consent", "suspended", "deactivated"].map((status) => <option key={status} value={status}>{status.replace(/_/g, " ")}</option>)}
        </select>
        <button type="submit" className={buttonClassName({ variant: "secondary" })}>Search</button>
      </form>
      <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
        {users.map((user) => (
          <li key={user.id}>
            <Link href={`/admin/users/${user.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
              <span>
                <span className="block font-semibold">{user.name}</span>
                <span className="block text-sm text-ink-muted">{user.email}</span>
              </span>
              <span className="text-sm">{user.role.replace("_", " ")} · {user.status.replace(/_/g, " ")}</span>
            </Link>
          </li>
        ))}
      </ul>
      {users.length === 0 ? <p className="mt-4 text-ink-muted">No accounts match.</p> : null}
    </>
  );
}

export default function AdminUsersPage(props: Props) {
  return (
    <>
      <PageHeader title="Users" description="Manage student, mentor, partner and staff accounts." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Users searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
