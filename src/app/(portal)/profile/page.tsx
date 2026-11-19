import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Profile",
  description: "Your personal details, education history and preferences.",
};

export default function ProfilePage() {
  return (
    <>
      <PageHeader
        title="Profile"
        description="Your personal details, education history and preferences."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
