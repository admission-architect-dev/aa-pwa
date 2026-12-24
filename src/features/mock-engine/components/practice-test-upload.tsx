"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { MAX_FILE_CHARS, MAX_MP3_BYTES } from "../practice-test-limits";
import { setTestFormStatus, uploadPracticeTest } from "../server/actions";

type Message = { tone: "error" | "success"; text: string; problems?: string[] };

const FILE_INPUT = "min-h-11 max-w-full text-sm font-normal";
const filesIn = (form: HTMLFormElement, name: string) => new FormData(form).getAll(name).filter((file): file is File => file instanceof File && file.size > 0);

/** Sends each recording in its own request (the hosting limits the size of one). Returns what went wrong, file by file. */
async function sendRecordings(formId: string, files: readonly File[], onProgress: (text: string) => void): Promise<string[]> {
  const problems: string[] = [];
  for (const [index, file] of files.entries()) {
    onProgress(`Adding recording ${index + 1} of ${files.length}…`);
    if (file.size > MAX_MP3_BYTES) {
      problems.push(`${file.name}: each recording can be up to 4 MB.`);
      continue;
    }
    try {
      const response = await fetch(`/api/v1/mock/practice-audio?${new URLSearchParams({ formId, name: file.name })}`, { method: "POST", headers: { "Content-Type": "audio/mpeg" }, body: file });
      if (response.ok) continue;
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      problems.push(`${file.name}: ${body?.error?.message ?? "couldn't be added. Try again."}`);
    } catch {
      problems.push(`${file.name}: couldn't be sent. Check your connection and try again.`);
    }
  }
  return problems;
}

/** Admin upload of one practice test file, with its Listening recordings if it has any. A bad file lists what to fix. */
export function PracticeTestUpload() {
  const router = useRouter();
  const [message, setMessage] = useState<Message | null>(null);
  const [progress, setProgress] = useState("Checking…");
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [file] = filesIn(event.currentTarget, "file");
    const recordings = filesIn(event.currentTarget, "recordings");
    setMessage(null);
    setSaved(null);
    setProgress("Checking…");
    if (!file) return setMessage({ tone: "error", text: "Choose a test file first." });
    if (file.size > MAX_FILE_CHARS) return setMessage({ tone: "error", text: "That file is too big for a practice test." });
    startTransition(async () => {
      const result = await uploadPracticeTest({ json: await file.text() });
      if (!result.ok) return setMessage({ tone: "error", text: result.error.message, problems: result.error.details.map((detail) => detail.message) });
      const preview = `/admin/question-bank/practice-tests/${result.data.formId}`;
      const problems = await sendRecordings(result.data.formId, recordings, setProgress);
      if (problems.length === 0) return router.push(`${preview}?upload=${result.data.outcome}`);
      setSaved(preview);
      setMessage({ tone: "error", text: "The test is saved as a draft, but some recordings weren't added.", problems });
    });
  }

  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-4">
      {message ? (
        <FormAlert tone={message.tone}>
          {message.text}
          {message.problems?.length ? <ul className="mt-2 list-disc pl-5">{message.problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul> : null}
          {saved ? <p className="mt-2"><a href={saved}>Open the draft</a> to add them there.</p> : null}
        </FormAlert>
      ) : null}
      <label className={LABEL_CLASS}>Test file (.json)<input name="file" type="file" accept=".json,application/json" required className={FILE_INPUT} /></label>
      <label className={LABEL_CLASS}>
        Listening recordings (.mp3), only for IELTS tests with Listening
        <input name="recordings" type="file" accept=".mp3,audio/mpeg" multiple className={FILE_INPUT} />
        <span className="text-sm font-normal text-ink-muted">Choose all four together. Keep their file names, because the names say which part each one is.</span>
      </label>
      <div><Button type="submit" disabled={pending}>{pending ? progress : "Check and save as draft"}</Button></div>
    </form>
  );
}

/** Adds the recordings a draft still needs. */
export function AddRecordings({ formId, missing }: { formId: string; missing: string[] }) {
  const router = useRouter();
  const [problems, setProblems] = useState<string[]>([]);
  const [progress, setProgress] = useState("Adding…");
  const [pending, startTransition] = useTransition();
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const files = filesIn(form, "recordings");
        if (files.length === 0) return setProblems(["Choose the recordings first."]);
        startTransition(async () => {
          setProblems(await sendRecordings(formId, files, setProgress));
          form.reset();
          router.refresh();
        });
      }}
      className="flex flex-col gap-4 rounded-card border border-warning/40 bg-surface p-5"
    >
      <div>
        <h2 className="text-lg font-bold">Listening recordings still needed: {missing.length}</h2>
        <p className="mt-1 text-ink-muted">You can publish once these are added:</p>
        <ul className="mt-1 list-disc pl-5 break-all">{missing.map((name) => <li key={name}>{name}</li>)}</ul>
      </div>
      {problems.length > 0 ? <FormAlert tone="error"><ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul></FormAlert> : null}
      <label className={LABEL_CLASS}>Recordings (.mp3)<input name="recordings" type="file" accept=".mp3,audio/mpeg" multiple className={FILE_INPUT} /></label>
      <div><Button type="submit" disabled={pending}>{pending ? progress : "Add recordings"}</Button></div>
    </form>
  );
}

/** Publishes or unpublishes the whole test. Students who have started can still finish after it's unpublished. */
export function PublishPracticeTestButton({ formId, live, blocked = false }: { formId: string; live: boolean; blocked?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <Button
        variant={live ? "secondary" : "primary"}
        disabled={pending || blocked}
        onClick={() =>
          startTransition(async () => {
            const result = await setTestFormStatus({ formId, status: live ? "retired" : "live" });
            setError(result.ok ? null : result.error.message);
            router.refresh();
          })
        }
      >
        {pending ? "Saving…" : live ? "Unpublish" : "Publish"}
      </Button>
      {blocked ? <span className="text-sm text-ink-muted">Add the recordings first.</span> : null}
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}
