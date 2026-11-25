import { connection } from "next/server";

import { getServerDeps } from "@/lib/server-deps";

import { InstallAppButton, PushToggle } from "./app-install";

/** SRD 5.6 and NOTIF-02: install the app and turn on notifications for this device. */
export async function AppSettingsSection() {
  await connection();
  const publicKey = getServerDeps().env.vapidPublicKey ?? null;
  return (
    <section aria-labelledby="app-settings" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
      <h2 id="app-settings" className="text-lg font-semibold">
        App and notifications
      </h2>
      <InstallAppButton />
      <PushToggle publicKey={publicKey} />
      <p className="text-sm text-ink-muted">Session reminders arrive any time; other notifications wait until 8:00 if they come between 22:00 and 8:00.</p>
    </section>
  );
}
