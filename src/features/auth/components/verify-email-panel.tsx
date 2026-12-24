"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button, buttonClassName } from "@/components/ui/button";
import { verifyEmail } from "@/features/auth/server/actions";

/**
 * AUTH-02. Confirming takes a click rather than happening on page load, because
 * email security scanners open links automatically and would use up the
 * single-use token before the person does.
 */
export function VerifyEmailPanel({ token, loginHref }: { token: string | null; loginHref: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: true; guardian: boolean } | { ok: false; message: string } | null>(null);

  if (!token) {
    return <FormAlert tone="error">This link is incomplete. Open the link from your email again, or request a new one from the log-in page.</FormAlert>;
  }
  if (result?.ok) {
    return (
      <div className="flex flex-col gap-5">
        <FormAlert tone="success">
          {result.guardian
            ? "Your email is confirmed. Because you're under 18, a parent or guardian needs to approve your account before you can book or pay. Log in, then send them a request from the Parent or guardian approval page."
            : "Your email is confirmed. You can log in now."}
        </FormAlert>
        <Link href={loginHref} className={buttonClassName({ size: "lg" })}>
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {result && !result.ok ? <FormAlert tone="error">{result.message}</FormAlert> : null}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const outcome = await verifyEmail({ token });
            setResult(outcome.ok ? { ok: true, guardian: outcome.data.status === "pending_guardian_consent" } : { ok: false, message: outcome.error.message });
          })
        }
      >
        {pending ? "Confirming…" : "Confirm my email"}
      </Button>
    </div>
  );
}
