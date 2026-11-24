import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { STATUS_LABEL } from "@/features/service-requests/components/request-detail";
import { listRequestsForStaff } from "@/features/service-requests/server/services";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Service requests", description: "Quote and run students' service requests." };

async function Requests() {
  await requirePermission("service:manage");
  const requests = await listRequestsForStaff(null, getServerDeps().clock.now());
  if (requests.length === 0) return <EmptyState title="No requests yet" description="Students' service requests will appear here." />;
  return (
    <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
      {requests.map((request) => (
        <li key={request.id}>
          <Link href={`/admin/service-requests/${request.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span>
              <span className="block font-semibold">{request.typeTitle}</span>
              <span className="block text-sm text-ink-muted">{request.studentName} · {request.studentEmail}</span>
            </span>
            <span>{STATUS_LABEL[request.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function AdminServiceRequestsPage() {
  return (
    <>
      <PageHeader title="Service requests" description="Quote and run students' service requests." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Requests />
      </Suspense>
    </>
  );
}
