import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { RetryDeliveryButton } from "@/features/notifications/components/notification-controls";
import { listFailedDeliveries } from "@/features/notifications/server/notification-center";
import { requirePermission } from "@/lib/auth/require";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

export const metadata: Metadata = {
  title: "Email delivery",
  description: "Emails that couldn't be sent after every retry.",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: DISPLAY_TIME_ZONE });

async function FailedDeliveries() {
  await requirePermission("notification:monitor");
  const { dead, retrying } = await listFailedDeliveries();
  return (
    <>
      <p className="mt-6 text-ink-muted">
        {retrying === 1 ? "1 email is" : `${retrying} emails are`} waiting for an automatic retry. Emails are tried 4 times over about half an
        hour before they appear below.
      </p>
      {dead.length === 0 ? (
        <EmptyState title="No failed emails" description="Every email has been delivered or is still being retried." />
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
          {dead.map((delivery) => (
            <li key={delivery.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{delivery.subject}</p>
                <p className="text-sm text-ink-muted">
                  To {delivery.to}, {delivery.attempts} attempts, last {dateFormat.format(new Date(delivery.updatedAt))}
                </p>
                {delivery.lastError ? <p className="text-sm text-danger">{delivery.lastError}</p> : null}
              </div>
              <RetryDeliveryButton deliveryId={delivery.id} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function AdminNotificationsPage() {
  return (
    <>
      <PageHeader title="Email delivery" description="Emails that couldn't be sent after every retry (NOTIF-03)." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <FailedDeliveries />
      </Suspense>
    </>
  );
}
