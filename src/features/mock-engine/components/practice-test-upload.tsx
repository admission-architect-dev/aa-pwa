"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { MAX_FILE_CHARS } from "../practice-test-limits";
import { setTestFormStatus, uploadPracticeTest } from "../server/actions";

type Message = { tone: "error" | "success"; text: string; problems?: string[] };

/** Admin upload of one practice test file. A good file opens its preview; a bad one lists what to fix. */
export function PracticeTestUpload() {
  const router = useRouter();
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("file");
    setMessage(null);
    if (!(file instanceof File) || file.size === 0) return setMessage({ tone: "error", text: "Choose a file first." });
    if (file.size > MAX_FILE_CHARS) return setMessage({ tone: "error", text: "That file is too big for a practice test." });
    startTransition(async () => {
      const result = await uploadPracticeTest({ json: await file.text() });
      if (!result.ok) return setMessage({ tone: "error", text: result.error.message, problems: result.error.details.map((detail) => detail.message) });
      router.push(`/admin/question-bank/practice-tests/${result.data.formId}?upload=${result.data.outcome}`);
    });
  }

  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-4">
      {message ? (
        <FormAlert tone={message.tone}>
          {message.text}
          {message.problems?.length ? <ul className="mt-2 list-disc pl-5">{message.problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul> : null}
        </FormAlert>
      ) : null}
      <label className={LABEL_CLASS}>Test file (.json)<input name="file" type="file" accept=".json,application/json" required className="min-h-11 text-sm font-normal" /></label>
      <div><Button type="submit" disabled={pending}>{pending ? "Checking…" : "Check and save as draft"}</Button></div>
    </form>
  );
}

/** Publishes or unpublishes the whole test. Students who have started can still finish after it's unpublished. */
export function PublishPracticeTestButton({ formId, live }: { formId: string; live: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <Button
        variant={live ? "secondary" : "primary"}
        disabled={pending}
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
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}
