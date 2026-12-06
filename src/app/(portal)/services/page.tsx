import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { STATUS_LABEL } from "@/features/service-requests/components/request-detail";
import { ServiceRequestForm } from "@/features/service-requests/components/service-forms";
import { listOwnRequests, serviceTypes } from "@/features/service-requests/server/services";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "Services",
  description: "Airport transfers, visa document review and more.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Services({ searchParams }: Props) {
  const user = await requireUser();
  const [types, requests] = await Promise.all([serviceTypes(), listOwnRequests(user, getServerDeps().clock.now())]);
  const active = types.filter((type) => type.active);
  const chosenKey = (await searchParams).type;
  const chosen = active.find((type) => type.key === chosenKey);
  return (
    <div className="mt-6 flex flex-col gap-10">
      {chosen ? (
        <section aria-labelledby="new-request" className="rounded-card border border-line bg-surface p-5">
          <h2 id="new-request" className="text-xl font-bold">{chosen.title}</h2>
          <p className="mb-4 text-ink-muted">{chosen.description}</p>
          <ServiceRequestForm type={chosen} />
          <p className="mt-4"><Link href="/services">Choose a different service</Link></p>
        </section>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {active.map((type) => (
            <li key={type.key} className="rounded-card border border-line bg-surface p-5">
              <h2 className="text-lg font-bold">{type.title}</h2>
              <p className="mt-1 text-ink-muted">{type.description}</p>
              <p className="mt-1 text-sm text-ink-muted">{type.chargeable ? "We'll send you a quote first." : "Free."}</p>
              <Link href={`/services?type=${type.key}`} className="mt-3 inline-flex min-h-11 items-center rounded-control bg-brand px-4 font-bold text-white no-underline hover:bg-brand-strong">Request</Link>
            </li>
          ))}
        </ul>
      )}
      {requests.length > 0 ? (
        <section aria-labelledby="requests">
          <h2 id="requests" className="text-xl font-bold tracking-tight">Your requests</h2>
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {requests.map((request) => (
              <li key={request.id}>
                <Link href={`/services/${request.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                  <span className="font-semibold">{request.typeTitle}</span>
                  <span>{STATUS_LABEL[request.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function ServicesPage(props: Props) {
  return (
    <>
      <PageHeader title="Services" description="Airport transfers, visa document review and more." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Services searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
