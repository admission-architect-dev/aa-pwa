import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { RequestDetail, STATUS_LABEL } from "@/features/service-requests/components/request-detail";
import { AcceptQuoteButton, CancelRequestButton, MessageForm } from "@/features/service-requests/components/service-forms";
import { getOwnRequest } from "@/features/service-requests/server/services";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Service request" };

async function Request({ params }: { params: Promise<{ requestId: string }> }) {
  const user = await requireUser();
  const { requestId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(requestId)) notFound();
  const request = await getOwnRequest(user, requestId, getServerDeps().clock.now());
  if (!request) notFound();
  return (
    <>
      <PageHeader title={request.typeTitle} description={STATUS_LABEL[request.status]} />
      <div className="mt-6 flex flex-col gap-8">
        <RequestDetail request={request} />
        <div className="flex flex-wrap gap-3">
          {request.status === "quoted" && request.quote && !request.quote.expired ? <AcceptQuoteButton requestId={request.id} /> : null}
          {request.status === "accepted" && request.orderId ? <Link href={`/payments/${request.orderId}`}>Finish paying</Link> : null}
          {["submitted", "quoted"].includes(request.status) ? <CancelRequestButton requestId={request.id} /> : null}
        </div>
        {!["completed", "cancelled"].includes(request.status) ? <MessageForm requestId={request.id} /> : null}
        <p><Link href="/services">Back to services</Link></p>
      </div>
    </>
  );
}

export default function ServiceRequestPage(props: PageProps<"/services/[requestId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Request params={props.params} />
    </Suspense>
  );
}
