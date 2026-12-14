"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button, buttonClassName } from "@/components/ui/button";

import { MAX_IMPORT_BYTES } from "../constants/catalogue-import.constants";
import { applyCatalogueImport } from "../server/actions";
import type { ApplyProgress, CataloguePreview } from "../server/catalogue-import";

type Phase = { kind: "idle" } | { kind: "preview"; preview: CataloguePreview } | { kind: "applying"; preview: CataloguePreview; progress: ApplyProgress | null } | { kind: "done"; preview: CataloguePreview; progress: ApplyProgress };

const STATUSES = [
  { key: "new", label: "New" },
  { key: "updated", label: "Updated" },
  { key: "unchanged", label: "Unchanged" },
  { key: "error", label: "Errors" },
] as const;

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const th = "px-3 py-2 font-semibold";
const td = "px-3 py-2 align-top";

function Counts({ preview }: { preview: CataloguePreview }) {
  return (
    <table className="w-full max-w-xl text-left text-sm">
      <caption className="sr-only">Rows by result</caption>
      <thead>
        <tr className="border-b border-line text-ink-muted">
          <th scope="col" className={th}>
            Sheet
          </th>
          {STATUSES.map((status) => (
            <th key={status.key} scope="col" className={`${th} text-right`}>
              {status.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(["universities", "courses"] as const).map((sheet) => (
          <tr key={sheet} className="border-b border-line last:border-0">
            <th scope="row" className={`${td} font-semibold capitalize`}>
              {sheet}
            </th>
            {STATUSES.map((status) => (
              <td key={status.key} className={`${td} text-right tabular-nums ${status.key === "error" && preview.counts[sheet].error > 0 ? "font-bold text-danger" : ""}`}>
                {preview.counts[sheet][status.key].toLocaleString("en-GB", { maximumFractionDigits: 0 })}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Admin → Universities → Import catalogue: upload → preview → confirm (applied in chunks). */
export function CatalogueImport({ backHref }: { backHref: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("file");
    setAlert(null);
    if (!(file instanceof File) || file.size === 0) return setFileError("Choose the .xlsx file to import.");
    if (!/\.xlsx$/i.test(file.name)) return setFileError("Use an Excel .xlsx file (File → Save As → Excel Workbook).");
    if (file.size > MAX_IMPORT_BYTES) return setFileError(`The file is too large (up to ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`);
    setFileError(null);
    startTransition(async () => {
      const response = await fetch(`/api/v1/admin/catalogue-import?fileName=${encodeURIComponent(file.name)}`, { method: "POST", body: file, headers: { "Content-Type": XLSX_TYPE } });
      const body = (await response.json().catch(() => null)) as (CataloguePreview & { error?: { message?: string; details?: { message: string }[] } }) | null;
      if (!response.ok || !body || body.error) {
        setAlert({ tone: "error", text: body?.error?.details?.[0]?.message ?? body?.error?.message ?? "The file couldn't be read. Please try again." });
        return;
      }
      setPhase({ kind: "preview", preview: body });
    });
  }

  function onApply(preview: CataloguePreview) {
    setAlert(null);
    setPhase({ kind: "applying", preview, progress: null });
    startTransition(async () => {
      // Each call applies a few chunks; keep going until everything is written.
      for (let call = 0; call < 2_000; call += 1) {
        const result = await applyCatalogueImport({ importId: preview.importId });
        if (!result.ok) {
          setAlert({ tone: "error", text: `${result.error.message} Nothing already written is lost: press Confirm again to carry on.` });
          setPhase({ kind: "preview", preview });
          return;
        }
        if (result.data.status === "applied") {
          setPhase({ kind: "done", preview, progress: result.data });
          setAlert({ tone: "success", text: "Import finished. The catalogue is updated." });
          router.refresh();
          return;
        }
        setPhase({ kind: "applying", preview, progress: result.data });
      }
    });
  }

  const preview = phase.kind === "idle" ? null : phase.preview;
  const progress = phase.kind === "applying" || phase.kind === "done" ? phase.progress : null;
  const percent = progress && progress.chunksTotal > 0 ? Math.round((progress.chunksDone / progress.chunksTotal) * 100) : 0;

  return (
    <div className="mt-6 flex flex-col gap-8">
      <section aria-labelledby="import-file" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
        <h2 id="import-file" className="text-lg font-semibold">
          1. Upload the workbook
        </h2>
        <p className="text-sm text-ink-muted">
          One .xlsx with a <strong>Universities</strong> sheet and a <strong>Courses</strong> sheet. Nothing changes until you confirm the preview.{" "}
          <a href="/api/v1/admin/catalogue-import/template" className="font-semibold text-link underline">
            Download the template
          </a>
          .
        </p>
        <form onSubmit={onUpload} noValidate className="flex flex-wrap items-end gap-3">
          <label className={LABEL_CLASS}>
            Catalogue file (.xlsx)
            <input name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-invalid={Boolean(fileError)} className={inputClassName(Boolean(fileError))} disabled={pending} />
            {fileError ? <span className={ERROR_CLASS}>{fileError}</span> : null}
          </label>
          <Button type="submit" disabled={pending}>
            {pending && phase.kind === "idle" ? "Checking the file…" : "Preview import"}
          </Button>
        </form>
      </section>

      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}

      {preview ? (
        <section aria-labelledby="import-preview" className="flex flex-col gap-5">
          <h2 id="import-preview" className="text-lg font-semibold">
            2. Check the preview: {preview.fileName}
          </h2>
          <Counts preview={preview} />
          {preview.notices.length > 0 ? (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {preview.notices.map((notice) => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
          ) : null}

          {preview.issueCount > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">
                {preview.issueCount.toLocaleString("en-GB", { maximumFractionDigits: 0 })} problem{preview.issueCount === 1 ? "" : "s"}: rows with errors are skipped
              </h3>
              <p>
                <a href={`/api/v1/admin/catalogue-import/report?importId=${preview.importId}`} className={buttonClassName({ variant: "secondary" })}>
                  Download the error report (CSV)
                </a>
              </p>
              <div className="max-h-96 overflow-auto rounded-card border border-line">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Row problems{preview.issueCount > preview.issues.length ? ` (first ${preview.issues.length})` : ""}</caption>
                  <thead className="sticky top-0 bg-surface">
                    <tr className="border-b border-line text-ink-muted">
                      <th scope="col" className={th}>Sheet</th>
                      <th scope="col" className={th}>Row</th>
                      <th scope="col" className={th}>University / course</th>
                      <th scope="col" className={th}>Column</th>
                      <th scope="col" className={th}>Problem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.issues.map((issue, index) => (
                      <tr key={`${issue.sheet}-${issue.row}-${issue.column}-${index}`} className="border-b border-line last:border-0">
                        <td className={td}>{issue.sheet}</td>
                        <td className={`${td} tabular-nums`}>{issue.row ?? ""}</td>
                        <td className={td}>{issue.label}</td>
                        <td className={td}>{issue.column ?? ""}</td>
                        <td className={td}>{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.issueCount > preview.issues.length ? <p className="text-sm text-ink-muted">Showing the first {preview.issues.length}; the report has all of them.</p> : null}
            </div>
          ) : (
            <p className="font-semibold text-success">No problems found.</p>
          )}

          {preview.changes.length > 0 ? (
            <details className="rounded-card border border-line bg-surface p-4">
              <summary className="cursor-pointer font-semibold">New and updated rows (first {preview.changes.length})</summary>
              <ul className="mt-3 flex max-h-80 flex-col gap-1 overflow-auto text-sm">
                {preview.changes.map((row) => (
                  <li key={`${row.sheet}-${row.row}`}>
                    <span className="text-ink-muted">
                      {row.sheet} row {row.row}:
                    </span>{" "}
                    {row.label} · <strong>{row.status === "new" ? "new" : `updated (${row.changes.join(", ")})`}</strong>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold">3. Confirm</h2>
            {phase.kind === "done" && progress ? (
              <p>
                Done: {progress.chunksTotal.toLocaleString("en-GB", { maximumFractionDigits: 0 })} batch{progress.chunksTotal === 1 ? "" : "es"} written
                {progress.failedWrites > 0 ? `, ${progress.failedWrites} row${progress.failedWrites === 1 ? "" : "s"} refused by the database (changed while importing; import the file again to retry them)` : ""}.{" "}
                <Link href={backHref} className="font-semibold text-link underline">
                  Back to universities
                </Link>
              </p>
            ) : preview.canApply ? (
              <>
                <p className="text-sm text-ink-muted">
                  Writes {(preview.counts.universities.new + preview.counts.universities.updated).toLocaleString("en-GB", { maximumFractionDigits: 0 })} universities and {(preview.counts.courses.new + preview.counts.courses.updated).toLocaleString("en-GB", { maximumFractionDigits: 0 })} courses. Unchanged and error rows are left alone. Large files are written in batches: keep this page open until it finishes.
                </p>
                {phase.kind === "applying" ? (
                  <div className="flex flex-col gap-1" role="status" aria-live="polite">
                    <progress max={100} value={percent} className="h-3 w-full max-w-xl" aria-label="Import progress" />
                    <span className="text-sm text-ink-muted">{progress ? `${progress.chunksDone} of ${progress.chunksTotal} batches written` : "Starting…"}</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    <Button onClick={() => onApply(preview)} disabled={pending}>
                      Confirm and import
                    </Button>
                    <Button variant="secondary" onClick={() => setPhase({ kind: "idle" })} disabled={pending}>
                      Start again
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm">Nothing to import: every row is unchanged or has an error.</p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
