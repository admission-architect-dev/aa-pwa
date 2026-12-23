"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { confirmMfaEnrollment, startMfaEnrollment } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

/** Groups of 4 so the setup key is easy to type into an app. */
const grouped = (key: string) => key.match(/.{1,4}/g)?.join(" ") ?? key;

/**
 * RBAC-04 first sign-in: add Admission Architect to an authenticator app,
 * confirm one code, then save the recovery codes (shown only this once).
 */
export function TwoStepSetup() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [setup, setSetup] = useState<{ setupKey: string; otpauthUri: string } | null>(null);
  const [done, setDone] = useState<{ recoveryCodes: string[]; home: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    startTransition(async () => {
      const result = await startMfaEnrollment({});
      if (result.ok) setSetup(result.data);
      else if (result.error.code === "UNAUTHENTICATED") router.replace("/login");
      else setFormError(result.error.message);
    });
  }, [router]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await confirmMfaEnrollment({ code: values.code ?? "", next: new URLSearchParams(window.location.search).get("next") ?? undefined });
      if (result.ok) {
        setDone(result.data);
        return;
      }
      if (result.error.code === "RATE_LIMITED" || result.error.code === "UNAUTHENTICATED") {
        router.replace("/login");
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.details.length > 0 ? null : result.error.message);
    });
  }

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <FormAlert tone="success">Two-step login is on.</FormAlert>
        <div>
          <h2 className="text-lg font-semibold">Save your recovery codes</h2>
          <p className="mt-1 text-sm text-ink-muted">
            If you lose your phone, each code lets you sign in once. Keep them somewhere safe, like a password manager. You won&apos;t see them again.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-canvas p-4 font-mono text-sm" aria-label="Recovery codes">
          {done.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(done.recoveryCodes.join("\n")).then(() => setCopied(true));
          }}
        >
          {copied ? "Copied" : "Copy the codes"}
        </Button>
        <Button
          type="button"
          size="lg"
          onClick={() => {
            router.push(done.home);
            router.refresh();
          }}
        >
          I&apos;ve saved them, continue
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink">
        <li>Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or 1Password).</li>
        <li>
          In the app, choose <strong>Add account</strong> → <strong>Enter a setup key</strong>, and type the key below. On this phone you can{" "}
          {setup ? <a href={setup.otpauthUri}>open it in your app</a> : "open it in your app"} instead.
        </li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="rounded-lg border border-line bg-canvas p-4">
        <p className="text-sm text-ink-muted">Setup key</p>
        <p className="mt-1 font-mono text-lg tracking-wide break-all select-all" aria-live="polite">
          {setup ? grouped(setup.setupKey) : "Preparing…"}
        </p>
      </div>
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <TextField
          name="code"
          label="6-digit code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          required
          maxLength={7}
          error={errors.code}
        />
        <Button type="submit" size="lg" disabled={pending || !setup}>
          {pending ? "Checking…" : "Turn on two-step login"}
        </Button>
      </form>
    </div>
  );
}
