import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Settings",
  description: "Account, privacy and notification settings.",
};

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Account, privacy and notification settings."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
