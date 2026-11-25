import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConnectGoogleSection } from "@/features/auth/components/connect-google-section";
import { SecurityPanel } from "@/features/auth/components/security-panel";
import { AppSettingsSection } from "@/features/notifications/components/app-settings-section";

export const metadata: Metadata = {
  title: "Settings",
  description: "Account, privacy and notification settings.",
};

type SettingsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function SettingsPage({ searchParams }: SettingsPageProps) {
  return (
    <>
      <PageHeader title="Settings" description="Account, privacy and notification settings." />
      <div className="mt-8 flex flex-col gap-10">
        <Suspense fallback={null}>
          <AppSettingsSection />
        </Suspense>
        <SecurityPanel />
        <Suspense fallback={null}>
          <ConnectGoogleSection searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
