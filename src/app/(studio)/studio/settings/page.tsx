import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { SecurityPanel } from "@/features/auth/components/security-panel";

export const metadata: Metadata = {
  title: "Settings",
  description: "Your password and signed-in devices.",
  robots: { index: false, follow: false },
};

export default function StudioSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your password and signed-in devices." />
      <div className="mt-8">
        <SecurityPanel />
      </div>
    </>
  );
}
