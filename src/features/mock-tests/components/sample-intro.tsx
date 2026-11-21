"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";
import { TurnstileWidget } from "@/features/auth/components/turnstile-widget";
import { currentUtm } from "@/features/leads/components/lead-form-parts";

import { startSample } from "../server/actions";

export function SampleIntro({ minutes, questionCount }: { minutes: number; questionCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const onToken = useCallback((value: string | null) => setToken(value), []);

  function begin() {
    const utm = currentUtm();
    startTransition(async () => {
      const result = await startSample({ turnstileToken: token ?? "", ...(utm ? { utm } : {}) });
      if (result.ok) {
        router.refresh();
        return;
      }
      setToken(null);
      setRound((value) => value + 1);
      setError(result.error.message);
    });
  }

  return (
    <div className="mx-auto max-w-content px-4 py-12 sm:px-6 sm:py-16">
      <div className="max-w-prose">
        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">Try a free IELTS Reading test</h1>
        <p className="mt-4 text-lg text-ink-muted">
          Read one Academic passage and answer {questionCount} questions in {minutes} minutes. No account needed to see your score.
        </p>
        <ul className="mt-8 list-disc space-y-2 pl-5">
          <li>The timer starts when you press Start and keeps running if you close the page.</li>
          <li>Your answers save as you go, so you can come back on this device.</li>
          <li>You get one free attempt.</li>
          <li>Create a free account afterwards to see the correct answers and why they are right.</li>
        </ul>
        <div className="mt-8 flex flex-col items-start gap-4">
          {error ? <FormAlert tone="error">{error}</FormAlert> : null}
          <TurnstileWidget key={round} onToken={onToken} />
          <Button size="lg" disabled={pending || !token} onClick={begin}>
            {pending ? "Starting…" : "Start the test"}
          </Button>
        </div>
      </div>
    </div>
  );
}
