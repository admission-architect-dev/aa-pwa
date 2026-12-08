import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import clsx from "clsx";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { MarkAllReadButton, MarkReadButton, PreferencesForm } from "@/features/notifications/components/notification-controls";
import { notificationCopy } from "@/features/notifications/notification-types";
import { getOwnPreferences, listOwnNotifications } from "@/features/notifications/server/notification-center";
import { requireUser } from "@/lib/auth/require";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Updates on your applications, bookings and requests.",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: DISPLAY_TIME_ZONE });

async function NotificationCentre() {
  const user = await requireUser();
  const [{ items, unread }, preferences] = await Promise.all([listOwnNotifications(user), getOwnPreferences(user)]);
  const copy = notificationCopy(user.role);
  return (
    <>
    <PageHeader title="Notifications" description={copy.description} />
    <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
      <section aria-labelledby="notifications-list">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="notifications-list" className="text-lg font-semibold">
            {unread > 0 ? `${unread} unread` : "All caught up"}
          </h2>
          {unread > 0 ? <MarkAllReadButton /> : null}
        </div>
        {items.length === 0 ? (
          <EmptyState title="No notifications yet" description={copy.empty} />
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {items.map((item) => (
              <li key={item.id} className={clsx("flex flex-wrap items-start justify-between gap-3 px-4 py-3", !item.read && "bg-brand-soft/40")}>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {item.href ? <Link href={item.href}>{item.title}</Link> : item.title}
                    {!item.read ? <span className="sr-only"> (unread)</span> : null}
                  </p>
                  <p className="text-ink-muted">{item.body}</p>
                  <p className="mt-1 text-sm text-ink-muted">{dateFormat.format(new Date(item.createdAt))}</p>
                </div>
                {!item.read ? <MarkReadButton notificationId={item.id} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="notification-choices" className="rounded-card border border-line bg-surface p-5">
        <h2 id="notification-choices" className="mb-4 text-lg font-semibold">
          Email choices
        </h2>
        <PreferencesForm initial={preferences} />
      </section>
    </div>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <>
      <Suspense
        fallback={
          <>
            <PageHeader title="Notifications" />
            <p className="mt-6 text-ink-muted">Loading notifications…</p>
          </>
        }
      >
        <NotificationCentre />
      </Suspense>
    </>
  );
}
