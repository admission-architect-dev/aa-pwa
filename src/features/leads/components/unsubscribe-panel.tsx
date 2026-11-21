"use client";

import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { unsubscribeFromMarketing } from "../server/actions";

/** Needs a click, because email scanners open links automatically. */
export function UnsubscribePanel({ token }: { token: string | null }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (!token) return <FormAlert tone="error">This unsubscribe link is incomplete. Open it from your email again.</FormAlert>;
  if (result?.ok) return <FormAlert tone="success">{result.message}</FormAlert>;

  return (
    <div className="flex flex-col gap-4">
      {result ? <FormAlert tone="error">{result.message}</FormAlert> : null}
      <div>
        <Button
          size="lg"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const outcome = await unsubscribeFromMarketing({ token });
              setResult(
                outcome.ok
                  ? { ok: true, message: "You're unsubscribed from marketing emails. We'll still reply to anything you ask us." }
                  : { ok: false, message: outcome.error.message },
              );
            })
          }
        >
          {pending ? "Unsubscribing…" : "Unsubscribe"}
        </Button>
      </div>
    </div>
  );
}
