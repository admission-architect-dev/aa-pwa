import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { RequestDetail, STATUS_LABEL } from "@/features/service-requests/components/request-detail";
import { MessageForm, QuoteForm, StaffStatusButtons } from "@/features/service-requests/components/service-forms";
import { getRequestForStaff } from "@/features/service-requests/server/services";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Service request" };

async function Request({ params }: { params: Promise<{ requestId: string }> }) {
  await requirePermission("service:manage");
  const { requestId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(requestId)) notFound();
  const request = await getRequestForStaff(requestId, getServerDeps().clock.now());
  if (!request) notFound();
  return (
    <>
      <PageHeader title={request.typeTitle} description={`${request.studentName ?? ""} · ${STATUS_LABEL[request.status]}`} />
      <div className="mt-6 flex flex-col gap-8">
        <RequestDetail request={request} />
        {request.chargeable && ["submitted", "quoted"].includes(request.status) ? (
          <section aria-labelledby="quote"><h2 id="quote" className="mb-2 text-lg font-semibold">Quote</h2><QuoteForm requestId={request.id} /></section>
        ) : null}
        <StaffStatusButtons requestId={request.id} status={request.status} chargeable={request.chargeable} />
        <MessageForm requestId={request.id} />
        <p><Link href="/admin/service-requests">Back to requests</Link></p>
      </div>
    </>
  );
}

export default function AdminServiceRequestPage(props: PageProps<"/admin/service-requests/[requestId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Request params={props.params} />
    </Suspense>
  );
}
