"use client";

import { useEffect, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";
import { startGoogleSignIn } from "@/features/auth/server/actions";

/** Google's "G" mark (Google's sign-in branding guidelines ask for it on the button). */
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 18 18" className="size-[18px] shrink-0">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

/**
 * AUTH-04 "Continue with Google". The server returns Google's address and the
 * browser goes there directly: a form redirect to another site would be blocked
 * by our Content-Security-Policy (form-action 'self').
 */
export function GoogleButton() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Stays on while the browser loads Google: the action finishes long before the page
  // leaves, and each extra click would start sign-in again and restart the trip.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // Back from Google restores this page from the cache: let the person try again.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  function onClick() {
    setError(null);
    startTransition(async () => {
      const result = await startGoogleSignIn({ next: new URLSearchParams(window.location.search).get("next") ?? undefined });
      if (result.ok) {
        setLeaving(true);
        window.location.assign(result.data.url);
        return;
      }
      setError(result.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <Button type="button" variant="secondary" size="lg" onClick={onClick} disabled={pending || leaving} className="gap-3">
        <GoogleMark />
        {pending || leaving ? "Opening Google…" : "Continue with Google"}
      </Button>
    </div>
  );
}
