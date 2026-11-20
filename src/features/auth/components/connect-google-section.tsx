import mongoose from "mongoose";

import { FormAlert } from "@/components/feedback/form-alert";
import { getEnv } from "@/config/env";
import { googleLinkMessage } from "@/features/auth/google-messages";
import { getCurrentUser } from "@/lib/auth/current-user";
import { googleProviderOptions } from "@/lib/auth/google";

import { ConnectGoogleForm } from "./connect-google-form";

type ConnectGoogleSectionProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Settings → Security: connect Google to a password account (AUTH-04). Render inside Suspense. */
export async function ConnectGoogleSection({ searchParams }: ConnectGoogleSectionProps) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user || !googleProviderOptions(getEnv())) return null;
  const accounts = mongoose.connection.collection<{ userId: string; providerId: string }>("accounts");
  const [linked, hasPassword] = await Promise.all([
    accounts.countDocuments({ userId: user.id, providerId: "google" }, { limit: 1 }),
    accounts.countDocuments({ userId: user.id, providerId: "credential" }, { limit: 1 }),
  ]);
  const error = googleLinkMessage(params.error);
  const justLinked = params.linked === "google" && linked > 0;

  return (
    <section aria-labelledby="google-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="google-heading" className="text-lg font-semibold">
          Google sign-in
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          {linked > 0 ? "Connected. You can sign in with Google or with your password." : "Connect Google to sign in with one click."}
        </p>
      </div>
      {justLinked ? <FormAlert tone="success">Google is connected.</FormAlert> : null}
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {linked === 0 && hasPassword > 0 ? <ConnectGoogleForm /> : null}
    </section>
  );
}
