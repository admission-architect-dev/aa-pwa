import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { EnquiryForm } from "@/features/leads/components/enquiry-form";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Contact us",
  description:
    "Tell The Admission Architect where you want to study and what help you need. A counsellor will reply within 24 hours to plan your next steps with you.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Contact" description="Tell us where you want to study. A counsellor will reply within 24 hours." />
      <div className="mt-8 max-w-2xl rounded-card border border-line bg-surface p-6 sm:p-8">
        <EnquiryForm />
      </div>
    </div>
  );
}
