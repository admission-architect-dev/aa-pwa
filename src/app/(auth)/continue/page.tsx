import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentUserOrProfile } from "@/lib/auth/current-user";
import { nextPathFor } from "@/lib/auth/next-path";
import { PROFILE_INCOMPLETE_STATUSES } from "@/lib/auth/user.model";

export const metadata: Metadata = {
  title: "Signing you in",
  robots: { index: false, follow: false },
};

/** Where Google sign-in lands (AUTH-04): sends each person to their own home, or to finish their account. */
async function Route({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<null> {
  const user = await getCurrentUserOrProfile();
  if (!user) redirect("/login");
  if (PROFILE_INCOMPLETE_STATUSES.has(user.status)) redirect("/finish-account");
  redirect(nextPathFor(user.role, (await searchParams).next));
}

export default function ContinuePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<p role="status" className="text-ink-muted">Signing you in…</p>}>
      <Route searchParams={searchParams} />
    </Suspense>
  );
}
