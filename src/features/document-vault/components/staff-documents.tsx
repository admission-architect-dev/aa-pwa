import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import type { SessionUser } from "@/lib/auth/session";

import { getStudentDocumentsForStaff } from "../server/documents";
import { DownloadButton, ReviewForm } from "./document-controls";

const REVIEW: Record<string, { tone: StatusTone; label: string }> = {
  pending: { tone: "warning", label: "Waiting for review" },
  approved: { tone: "success", label: "Approved" },
  rejected: { tone: "danger", label: "Sent back" },
  not_needed: { tone: "neutral", label: "No review needed" },
};

/** A student's documents for their counsellor or an Admin (DOC-03, DOC-08). */
export async function StaffDocuments({ user, studentId }: { user: SessionUser; studentId: string }) {
  const data = await getStudentDocumentsForStaff(user, studentId);
  if (!data) notFound();
  return (
    <>
      <PageHeader title={`Documents: ${data.name}`} description="Shared documents. Every download is recorded." actions={<a href={`/api/v1/documents/zip?studentId=${studentId}`} className={buttonClassName({ variant: "secondary" })}>Download approved as ZIP</a>} />
      {data.items.length === 0 ? <p className="mt-6 text-ink-muted">No documents shared with you yet.</p> : null}
      <ul className="mt-6 flex flex-col gap-3">
        {data.items.map((item) => (
          <li key={item.documentId} className="rounded-[18px] border border-line bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-ink">
                {item.title}
                {item.slot > 1 ? ` #${item.slot}` : ""}
                {item.sensitivity === "high" ? <span className="text-sm font-normal text-ink-muted"> · private</span> : null}
              </p>
              <StatusPill tone={(REVIEW[item.review] ?? REVIEW.pending!).tone}>{REVIEW[item.review]?.label ?? item.review.replace("_", " ")}</StatusPill>
            </div>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {item.versions.map((version) => (
                <li key={version.id}>{version.scanStatus === "clean" ? <DownloadButton versionId={version.id} label={`Version ${version.version}`} /> : `Version ${version.version}: blocked`}</li>
              ))}
            </ul>
            {item.review === "pending" ? <div className="mt-3"><ReviewForm documentId={item.documentId} /></div> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
