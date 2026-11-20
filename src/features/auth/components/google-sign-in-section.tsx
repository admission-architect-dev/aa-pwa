import { FormAlert } from "@/components/feedback/form-alert";
import { getEnv } from "@/config/env";
import { googleSignInMessage } from "@/features/auth/google-messages";
import { googleProviderOptions } from "@/lib/auth/google";

import { GoogleButton } from "./google-button";

type GoogleSignInSectionProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * AUTH-04: the Google button (only when Google is configured) and the message
 * for a failed Google sign-in (?error=). Render inside Suspense: it reads the URL.
 */
export async function GoogleSignInSection({ searchParams }: GoogleSignInSectionProps) {
  const message = googleSignInMessage((await searchParams).error);
  const available = googleProviderOptions(getEnv()) !== null;
  if (!message && !available) return null;
  return (
    <div className="mb-6 flex flex-col gap-4">
      {message ? <FormAlert tone="error">{message}</FormAlert> : null}
      {available ? (
        <>
          <GoogleButton />
          <p className="flex items-center gap-3 text-sm text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            or use your email
          </p>
        </>
      ) : null}
    </div>
  );
}
