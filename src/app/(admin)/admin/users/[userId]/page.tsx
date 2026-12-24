import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { TestAccess } from "@/features/admin/components/test-access";
import { MentorJobsForm, UserActions } from "@/features/admin/components/user-actions";
import { RoleAndStatus } from "@/features/admin/components/user-list";
import { getUserForAdmin } from "@/features/admin/server/admin-users";
import { getAdminTestAccess } from "@/features/mock-engine/server/practice-access";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";
import { countryNameOf, countryOptions } from "@/lib/countries";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

export const metadata: Metadata = { title: "User" };

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: DISPLAY_TIME_ZONE });

async function User({ params }: { params: Promise<{ userId: string }> }) {
  const viewer = await requirePermission("user:read");
  const { userId } = await params;
  if (!/^[\w-]{1,64}$/.test(userId)) notFound();
  const user = await getUserForAdmin(userId, getServerDeps().clock.now());
  if (!user) notFound();
  const testAccess = viewer.permissions.has("account:manage") && user.role === "student" ? await getAdminTestAccess(user.id, getServerDeps().clock.now()) : null;
  return (
    <>
      <p className="mb-2">
        <Link href="/admin/users" className="inline-flex min-h-11 items-center gap-1 font-semibold text-link underline">
          <span aria-hidden="true">←</span> Back to users
        </Link>
      </p>
      <PageHeader title={user.name} description={user.email} />
      <p className="mt-2 font-semibold text-ink">
        <RoleAndStatus role={user.role} status={user.status} under18={user.under18} />
      </p>
      <dl className="mt-6 grid max-w-2xl gap-x-6 gap-y-1 sm:grid-cols-[14rem_1fr]">
        <dt className="text-ink-muted">Joined</dt>
        <dd>{dateFormat.format(new Date(user.createdAt))}</dd>
        <dt className="text-ink-muted">Country</dt>
        <dd>{user.countryCode ? countryNameOf(user.countryCode, countryOptions()) : "–"}</dd>
        <dt className="text-ink-muted">Phone</dt>
        <dd>{user.phone ?? "–"}</dd>
        <dt className="text-ink-muted">Two-step sign-in</dt>
        <dd>{user.hasTwoStep ? "Set up" : "Not set up"}</dd>
        <dt className="text-ink-muted">Orders, bookings, documents</dt>
        <dd>
          {user.counts.orders}, {user.counts.bookings}, {user.counts.documents}
        </dd>
        {user.parents.length > 0 || (user.under18 && user.role === "student") ? (
          <>
            <dt className="text-ink-muted">Parents</dt>
            <dd>
              {user.parents.length === 0 ? "None linked yet" : null}
              {user.parents.map((person) => (
                <Link key={person.id} href={`/admin/users/${person.id}`} className="mr-3">
                  {person.name}
                </Link>
              ))}
            </dd>
          </>
        ) : null}
        {user.children.length > 0 ? (
          <>
            <dt className="text-ink-muted">Children</dt>
            <dd>
              {user.children.map((person) => (
                <Link key={person.id} href={`/admin/users/${person.id}`} className="mr-3">
                  {person.name}
                </Link>
              ))}
            </dd>
          </>
        ) : null}
        {user.deletion ? (
          <>
            <dt className="text-ink-muted">Deletion</dt>
            <dd>
              Asked {dateFormat.format(new Date(user.deletion.requestedAt))}, erased {dateFormat.format(new Date(user.deletion.eraseAfter))}
            </dd>
          </>
        ) : null}
      </dl>
      <p className="mt-4 flex flex-wrap gap-2">
        {viewer.permissions.has("document:manage") ? <Link href={`/admin/documents/${user.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand">Documents</Link> : null}
        {viewer.permissions.has("shortlist:manage") && user.role === "student" ? <Link href={`/admin/shortlists/${user.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand">University shortlist</Link> : null}
        {viewer.permissions.has("application:manage") && user.role === "student" ? <Link href={`/admin/applications/student/${user.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand">Applications</Link> : null}
        {viewer.permissions.has("psy:unlock") && user.role === "student" ? <Link href={`/admin/career-test/${user.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand">Career test</Link> : null}
        {viewer.permissions.has("audit:read") ? <Link href={`/admin/audit?targetId=${user.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand">Audit history</Link> : null}
      </p>
      {viewer.permissions.has("account:manage") && user.mentorJobs ? (
        <section aria-labelledby="mentor-jobs" className="mt-8">
          <h2 id="mentor-jobs" className="mb-3 text-lg font-semibold">
            Mentor&apos;s jobs
          </h2>
          <MentorJobsForm userId={user.id} jobs={user.mentorJobs} />
        </section>
      ) : null}
      {testAccess ? (
        <section aria-labelledby="test-access" className="mt-8">
          <h2 id="test-access" className="mb-3 text-lg font-semibold">
            Practice test access
          </h2>
          <TestAccess key={JSON.stringify(testAccess)} userId={user.id} name={user.name} data={testAccess} />
        </section>
      ) : null}
      {viewer.permissions.has("account:manage") ? (
        <section aria-labelledby="actions" className="mt-8">
          <h2 id="actions" className="mb-3 text-lg font-semibold">
            Account actions
          </h2>
          <UserActions userId={user.id} name={user.name} status={user.status} role={user.role} canAssignRoles={viewer.permissions.has("role:assign")} pendingDeletion={Boolean(user.deletion)} />
        </section>
      ) : null}
    </>
  );
}

export default function AdminUserPage(props: PageProps<"/admin/users/[userId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <User params={props.params} />
    </Suspense>
  );
}
