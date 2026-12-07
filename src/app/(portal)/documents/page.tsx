import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StudentOnly } from "@/features/auth/components/student-only";
import { StatusPill } from "@/components/ui/status-pill";
import { isWaitingForParent } from "@/features/auth/components/needs-approval";
import { DeleteDocumentButton, DownloadButton, ShareToggle, UploadButton } from "@/features/document-vault/components/document-controls";
import { slotStatus } from "@/features/document-vault/components/document-status";
import { directUploadsEnabled, getChecklist } from "@/features/document-vault/server/documents";
import { HelpTip } from "@/features/help/components/help-views";
import { DEFAULT_TIPS } from "@/features/help/help-content";
import { requireUser } from "@/lib/auth/require";
import { uploadLimitText } from "@/lib/files/prepare-upload";

export const metadata: Metadata = {
  title: "Documents",
  description: "Upload once. Your counsellor checks and approves each file.",
};

const sectionId = (section: string) => `section-${section.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

async function Vault() {
  const user = await requireUser();
  const waiting = isWaitingForParent(user.status);
  // R110: with R2 storage, files go straight there, so the type's own limit applies.
  const direct = directUploadsEnabled();
  const { items, usedBytes, quotaBytes } = await getChecklist(user.id);
  const sections = [...new Set(items.map((item) => item.section))];
  const done = items.filter((item) => item.need === "required" && item.slots[0]?.versions.some((version) => version.scanStatus === "clean")).length;
  const required = items.filter((item) => item.need === "required").length;
  const percent = required > 0 ? Math.round((done / required) * 100) : 0;
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-4 rounded-[22px] border border-line bg-surface p-5">
        <div
          role="img"
          aria-label={`${done} of ${required} required documents uploaded`}
          className="grid size-20 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(var(--color-link) ${percent}%, var(--color-line) 0)` }}
        >
          <span aria-hidden="true" className="grid size-[3.75rem] place-items-center rounded-full bg-surface font-extrabold text-brand">
            {done}/{required}
          </span>
        </div>
        <div>
          <p>
            <strong>
              {done} of {required}
            </strong>{" "}
            required documents uploaded
          </p>
          <p className="text-sm text-ink-muted">
            Storage: {(usedBytes / 1024 / 1024).toFixed(1)} MB of {Math.round(quotaBytes / 1024 / 1024)} MB
          </p>
        </div>
      </div>

      <section aria-labelledby="forms-to-sign" className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-accent-line bg-accent-soft p-5">
        <div className="max-w-xl">
          <h2 id="forms-to-sign" className="font-extrabold text-brand">
            Forms to sign
          </h2>
          <p className="mt-1 text-sm text-ink">Sign the Data Protection and Consent Form and the Client Service Agreement here in the app. No printing or scanning.</p>
        </div>
        <Link href="/documents/forms" className="inline-flex min-h-11 items-center rounded-control bg-brand px-5 font-bold text-white no-underline hover:bg-brand-strong">
          Open your forms
        </Link>
      </section>

      <p className="mt-4 text-sm text-ink-muted">
        Your checklist follows the countries and level in your profile. Your files are stored securely. Passports, IDs and bank documents are only seen by
        you, a mentor you share them with, and our admin team.
      </p>

      {sections.length > 1 ? (
        <nav aria-label="Document sections" className="mt-6 flex flex-wrap gap-2">
          {sections.map((section) => (
            <a
              key={section}
              href={`#${sectionId(section)}`}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand"
            >
              {section}
            </a>
          ))}
        </nav>
      ) : null}

      {sections.map((section) => (
        <section key={section} aria-labelledby={sectionId(section)} className="mt-8 scroll-mt-20">
          <h2 id={sectionId(section)} className="text-lg font-extrabold text-brand">
            {section}
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {items
              .filter((item) => item.section === section)
              .map((item) => (
                <li key={item.key} className="rounded-[18px] border border-line bg-surface p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold text-ink">
                      {item.title}
                      {Object.hasOwn(DEFAULT_TIPS, item.key) ? <HelpTip tipKey={item.key} label={item.title} /> : null}
                      {item.need === "required" ? <span className="ml-2 text-sm font-normal text-ink-muted">· required</span> : null}
                      {item.sensitivity === "high" ? <span className="ml-1 text-sm font-normal text-ink-muted">· private</span> : null}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {item.stage} · {item.allowed.join(", ")} · {uploadLimitText(item.maxMb, direct)}
                    </p>
                  </div>
                  <ul className="mt-3 flex flex-col gap-3">
                    {item.slots.map((slot) => {
                      const status = slotStatus(slot.versions.length > 0, slot.review, item.need === "required");
                      return (
                        <li key={slot.slot} className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="flex items-center gap-2 text-sm">
                              {item.slots.length > 1 ? <span className="text-ink-muted">#{slot.slot}</span> : null}
                              <StatusPill tone={status.tone}>{status.label}</StatusPill>
                            </span>
                            <span className="flex flex-wrap items-center gap-4">
                              <UploadButton typeKey={item.key} slot={slot.slot} label={slot.versions.length === 0 ? "Upload" : "Upload a new version"} maxMb={item.maxMb} waitingForParent={waiting} direct={direct} />
                              {slot.documentId ? <ShareToggle documentId={slot.documentId} shared={slot.shared} /> : null}
                              {slot.documentId ? <DeleteDocumentButton documentId={slot.documentId} /> : null}
                            </span>
                          </div>
                          {slot.versions.length > 0 ? (
                            <ul className="flex flex-col gap-1 text-sm">
                              {slot.versions.map((version) => (
                                <li key={version.id}>
                                  {version.scanStatus === "clean" ? (
                                    <DownloadButton versionId={version.id} label={version.name} />
                                  ) : (
                                    <span className="text-danger">Version {version.version} was blocked by the virus check</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      );
                    })}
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
  // QA #38: the vault is the student's; parents use /documents/forms only.
  return (
    <StudentOnly>
      <PageHeader title="Documents" description="Upload once. Your counsellor checks and approves each file." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading your documents…</p>}>
        <Vault />
      </Suspense>
    </StudentOnly>
  );
}
