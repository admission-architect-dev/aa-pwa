"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { HOST_TOO_LARGE_MESSAGE, prepareUpload, uploadLimitBytes } from "@/lib/files/prepare-upload";

import { deleteDocument, finishDirectUpload, getDocumentLink, reviewDocument, shareDocument, startDirectUpload } from "../server/actions";

/**
 * DOC-01: sends the file as raw bytes; the server checks its real type, size and for viruses.
 * `waitingForParent`: an under-18 account without approval yet (AUTH-08): the button is shown
 * disabled with the reason next to it; the server refuses the upload anyway.
 */
export function UploadButton({ typeKey, slot, label, maxMb, waitingForParent = false, direct = false }: { typeKey: string; slot: number; label: string; maxMb: number; waitingForParent?: boolean; direct?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    startTransition(async () => {
      // QA bug #29: shrink large phone photos to fit; the server still checks everything.
      const prepared = await prepareUpload(file, uploadLimitBytes(maxMb, direct));
      if (!prepared.ok) return setError(prepared.message);
      if (direct) {
        // R110: past Vercel's 4.5 MB limit, the file goes straight to storage with a one-time link,
        // then the server reads it back and runs the same checks before keeping it.
        const started = await startDirectUpload({ type: typeKey, slot, name: prepared.name.slice(0, 200), size: prepared.body.size });
        if (!started.ok) return setError(started.error.message);
        const sent = await fetch(started.data.url, { method: "PUT", body: prepared.body }).catch(() => null);
        if (!sent?.ok) return setError("Upload failed. Check your connection and try again.");
        const finished = await finishDirectUpload({ uploadId: started.data.uploadId });
        if (!finished.ok) setError(finished.error.message);
        router.refresh();
        return;
      }
      const query = new URLSearchParams({ type: typeKey, slot: String(slot), name: prepared.name.slice(0, 200) });
      const response = await fetch(`/api/v1/documents?${query.toString()}`, { method: "POST", body: prepared.body });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message = typeof body === "object" && body && "error" in body && typeof body.error === "object" && body.error && "message" in body.error ? String(body.error.message) : response.status === 413 ? HOST_TOO_LARGE_MESSAGE : "Upload failed. Check your connection and try again.";
        setError(message);
      }
      router.refresh();
    });
  }
  const noteId = `upload-approval-${typeKey}-${slot}`;
  return (
    // items-start: the button keeps its own width when an error or note sits under it.
    <span className="inline-flex max-w-full flex-col items-start gap-1">
      <label
        aria-disabled={waitingForParent || undefined}
        className={`inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong bg-surface px-4 font-bold text-brand focus-within:ring-2 focus-within:ring-link ${waitingForParent ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-brand"}`}
      >
        <span>{pending ? "Uploading…" : label}</span>
        <input type="file" className="sr-only" onChange={onChange} disabled={pending || waitingForParent} aria-describedby={waitingForParent ? noteId : undefined} />
      </label>
      {waitingForParent ? <NeedsApprovalNote id={noteId} /> : null}
      {error ? (
        <span role="alert" className="max-w-xs text-sm text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** DOC-03: asks for a 5-minute link and opens it. */
export function DownloadButton({ versionId, label }: { versionId: string; label: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className="inline-flex min-h-11 min-w-11 items-center text-left font-medium text-link underline disabled:opacity-60"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await getDocumentLink({ versionId });
            if (!result.ok) return setError(result.error.message);
            window.location.href = result.data.url;
          })
        }
      >
        {label}
      </button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}

export function ShareToggle({ documentId, shared }: { documentId: string; shared: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={shared}
        disabled={pending}
        onChange={(event) =>
          startTransition(async () => {
            await shareDocument({ documentId, shared: event.target.checked });
            router.refresh();
          })
        }
      />
      Share with my mentors
    </label>
  );
}

export function DeleteDocumentButton({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await deleteDocument({ documentId });
          router.refresh();
        })
      }
    >
      Remove
    </Button>
  );
}

export function ReviewForm({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const submit = (decision: "approved" | "rejected", note: string) =>
    startTransition(async () => {
      const result = await reviewDocument({ documentId, decision, note });
      setMessage(result.ok ? { tone: "success", text: decision === "approved" ? "Approved." : "Sent back." } : { tone: "error", text: result.error.message });
      router.refresh();
    });
  return (
    <form
      method="post"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        submit("approved", String(new FormData(event.currentTarget).get("note") ?? ""));
      }}
      className="flex flex-wrap items-end gap-2"
    >
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <label className={LABEL_CLASS}>Note<input name="note" maxLength={500} className={inputClassName()} /></label>
      <Button type="submit" disabled={pending}>Approve</Button>
      <Button
        variant="secondary"
        disabled={pending}
        onClick={(event) => {
          const form = (event.currentTarget as HTMLButtonElement).form;
          submit("rejected", form ? String(new FormData(form).get("note") ?? "") : "");
        }}
      >
        Send back
      </Button>
    </form>
  );
}
