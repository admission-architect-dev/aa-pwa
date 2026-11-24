import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SettingForm } from "@/features/settings/components/settings-form";
import { listSettingsForAdmin } from "@/features/settings/server/settings";
import { SETTING_GROUPS, SETTINGS, type SettingGroup } from "@/features/settings/settings.registry";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide configuration.",
};

function SettingsLink({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <Link href={href} className="block rounded-card border border-line bg-surface p-4 no-underline hover:bg-canvas">
      <span className="block font-semibold text-ink">{title}</span>
      <span className="block text-sm text-ink-muted">{text}</span>
    </Link>
  );
}

/** Each part is shown only to people who can use it; the actions check again. */
async function SettingsContent() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      {user.permissions.has("cost-rates:manage") ? (
        <SettingsLink href="/admin/cost-rates" title="Cost calculator rates" text="Update and publish monthly UK living costs." />
      ) : null}
      {user.permissions.has("notification:monitor") ? (
        <SettingsLink href="/admin/notifications" title="Email delivery" text="See emails that couldn't be sent and try them again." />
      ) : null}
    </div>
  );
  if (!user.permissions.has("settings:manage")) {
    return (
      <>
        {links}
        <p className="mt-6 text-ink-muted">Business rules can only be changed by a Super Admin.</p>
      </>
    );
  }
  const settings = await listSettingsForAdmin();
  const groups = Object.keys(SETTING_GROUPS) as SettingGroup[];
  return (
    <>
      {links}
      {groups.map((group) => (
        <section key={group} aria-labelledby={`group-${group}`} className="mt-10">
          <h2 id={`group-${group}`} className="text-xl font-bold tracking-tight">
            {SETTING_GROUPS[group]}
          </h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {settings
              .filter((setting) => SETTINGS[setting.key].group === group)
              .map((setting) => (
                <SettingForm key={setting.key} settingKey={setting.key} value={setting.value} isDefault={setting.isDefault} />
              ))}
          </div>
        </section>
      ))}
    </>
  );
}

export default function AdminSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Business rules and platform configuration. Every change is recorded in the audit log." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading settings…</p>}>
        <SettingsContent />
      </Suspense>
    </>
  );
}
