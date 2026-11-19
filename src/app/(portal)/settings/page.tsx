import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { SecurityPanel } from "@/features/auth/components/security-panel";

export const metadata: Metadata = {
  title: "Settings",
  description: "Account, privacy and notification settings.",
};

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Account, privacy and notification settings." />
      <div className="mt-8">
        <SecurityPanel />
      </div>
    </>
  );
}
