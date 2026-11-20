import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentUserOrProfile } from "@/lib/auth/current-user";
import { homePathFor } from "@/lib/auth/session-policy";
import { PROFILE_INCOMPLETE_STATUSES } from "@/lib/auth/user.model";

export const metadata: Metadata = {
  title: "Signing you in",
  robots: { index: false, follow: false },
};

/** Where Google sign-in lands (AUTH-04): sends each person to their own home, or to finish their account. */
async function Route(): Promise<null> {
  const user = await getCurrentUserOrProfile();
  if (!user) redirect("/login");
  if (PROFILE_INCOMPLETE_STATUSES.has(user.status)) redirect("/finish-account");
  redirect(homePathFor(user.role));
}

export default function ContinuePage() {
  return (
    <Suspense fallback={<p role="status" className="text-ink-muted">Signing you in…</p>}>
      <Route />
    </Suspense>
  );
}
