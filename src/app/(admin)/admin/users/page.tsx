import type { Metadata } from "next";
import { Suspense } from "react";

import { inputClassName } from "@/components/forms/field-styles";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { ACCOUNT_STATUS_WORDS, AdminUserList, ROLE_WORDS } from "@/features/admin/components/user-list";
import { searchUsers } from "@/features/admin/server/admin-users";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Users", description: "Students, parents, mentors, partners and staff." };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Users({ searchParams }: Props) {
  await requirePermission("user:read");
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? params[key] : "");
  const users = await searchUsers({ q: text("q"), role: text("role"), status: text("status") }, getServerDeps().clock.now());
  const label = "flex flex-col gap-1 text-sm font-semibold text-brand";
  return (
    <>
      <form className="mt-6 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end" role="search">
        <label className={label}>
          Search users
          <input name="q" type="search" defaultValue={text("q")} placeholder="Name or email" className={inputClassName()} />
        </label>
        <label className={label}>
          Role
          <select name="role" defaultValue={text("role")} className={inputClassName()}>
            <option value="">Any role</option>
            {["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"].map((role) => <option key={role} value={role}>{ROLE_WORDS[role as keyof typeof ROLE_WORDS]}</option>)}
          </select>
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue={text("status")} className={inputClassName()}>
            <option value="">Any status</option>
            {["active", "pending_verification", "pending_profile", "pending_guardian_consent", "suspended", "deactivated"].map((status) => <option key={status} value={status}>{ACCOUNT_STATUS_WORDS[status as keyof typeof ACCOUNT_STATUS_WORDS]}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClassName({ variant: "secondary" })}>Search</button>
      </form>
      <div className="mt-6">
        <AdminUserList users={users} />
      </div>
    </>
  );
}

export default function AdminUsersPage(props: Props) {
  return (
    <>
      <PageHeader title="Users" description="Students, parents, mentors, partners and staff." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Users searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
