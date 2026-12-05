import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { DeleteDocumentButton, DownloadButton, ShareToggle, UploadButton } from "@/features/document-vault/components/document-controls";
import { getChecklist } from "@/features/document-vault/server/documents";
import { HelpTip } from "@/features/help/components/help-views";
import { DEFAULT_TIPS } from "@/features/help/help-content";
import { requireUser } from "@/lib/auth/require";
import { uploadLimitText } from "@/lib/files/prepare-upload";

export const metadata: Metadata = {
  title: "Documents",
  description: "Upload and manage your application documents.",
};

const REVIEW_LABEL: Record<string, string> = { pending: "Waiting for review", approved: "Approved", rejected: "Needs a new upload", not_needed: "Uploaded" };

async function Vault() {
  const user = await requireUser();
  const { items, usedBytes, quotaBytes } = await getChecklist(user.id);
  const sections = [...new Set(items.map((item) => item.section))];
  const done = items.filter((item) => item.need === "required" && item.slots[0]?.versions.some((version) => version.scanStatus === "clean")).length;
  const required = items.filter((item) => item.need === "required").length;
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-6 rounded-card border border-line bg-surface p-4">
        <p><strong>{done} of {required}</strong> required documents uploaded</p>
        <p className="text-ink-muted">Storage: {(usedBytes / 1024 / 1024).toFixed(1)} MB of {Math.round(quotaBytes / 1024 / 1024)} MB</p>
      </div>
      <div className="mt-6 rounded-card border border-brand bg-brand-soft p-4">
        <h2 className="font-bold">Forms to sign</h2>
        <p className="mt-1 text-ink">Sign the Data Protection and Consent Form and the Client Service Agreement here in the app. No printing or scanning.</p>
        <Link href="/documents/forms" className="mt-2 inline-block font-semibold text-brand-strong underline">
          Open your forms
        </Link>
      </div>
      <p className="mt-4 text-sm text-ink-muted">
        Your checklist follows the countries and level in your profile. Files are checked for viruses and renamed for you. Passports, IDs and bank
        documents are only seen by you, a mentor you share them with, and our admin team.
      </p>
      {sections.map((section) => (
        <section key={section} aria-labelledby={`section-${section}`} className="mt-10">
          <h2 id={`section-${section}`} className="text-xl font-bold tracking-tight">{section}</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {items.filter((item) => item.section === section).map((item) => (
              <li key={item.key} className="rounded-card border border-line bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">
                    {item.title}
                    {Object.hasOwn(DEFAULT_TIPS, item.key) ? <HelpTip tipKey={item.key} label={item.title} /> : null}
                    {item.need === "required" ? <span className="ml-2 text-sm font-normal text-ink-muted">required</span> : null}
                    {item.sensitivity === "high" ? <span className="ml-2 text-sm font-normal text-ink-muted">· private</span> : null}
                  </p>
                  <p className="text-sm text-ink-muted">{item.stage} · {item.allowed.join(", ")} · {uploadLimitText(item.maxMb)}</p>
                </div>
                <ul className="mt-3 flex flex-col gap-3">
                  {item.slots.map((slot) => (
                    <li key={slot.slot} className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm">
                          {item.slots.length > 1 ? `#${slot.slot} · ` : ""}
                          {slot.versions.length === 0 ? "Not uploaded" : REVIEW_LABEL[slot.review ?? "pending"]}
                        </span>
                        <span className="flex flex-wrap items-center gap-4">
                          <UploadButton typeKey={item.key} slot={slot.slot} label={slot.versions.length === 0 ? "Upload" : "Upload a new version"} maxMb={item.maxMb} />
                          {slot.documentId ? <ShareToggle documentId={slot.documentId} shared={slot.shared} /> : null}
                          {slot.documentId ? <DeleteDocumentButton documentId={slot.documentId} /> : null}
                        </span>
                      </div>
                      {slot.versions.length > 0 ? (
                        <ul className="flex flex-col gap-1 text-sm">
                          {slot.versions.map((version) => (
                            <li key={version.id}>
                              {version.scanStatus === "clean" ? <DownloadButton versionId={version.id} label={version.name} /> : <span className="text-danger">Version {version.version} was blocked by the virus check</span>}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function DocumentsPage() {
  return (
    <>
      <PageHeader title="Documents" description="Upload and manage your application documents." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading your documents…</p>}>
        <Vault />
      </Suspense>
    </>
  );
}
