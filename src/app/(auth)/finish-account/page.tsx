import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { FinishAccountForm } from "@/features/auth/components/finish-account-form";
import { getCurrentUserOrProfile } from "@/lib/auth/current-user";
import { PROFILE_INCOMPLETE_STATUSES, UserModel } from "@/lib/auth/user.model";

export const metadata: Metadata = {
  title: "Finish your account",
  description: "A few details we need before you start.",
  robots: { index: false, follow: false },
};

/** Only someone who signed up with Google and hasn't finished yet gets the form (AUTH-04). */
async function FinishAccount() {
  const user = await getCurrentUserOrProfile();
  if (!user) redirect("/login");
  if (!PROFILE_INCOMPLETE_STATUSES.has(user.status)) redirect("/continue");
  const record = await UserModel.findById(user.id).select({ name: 1 }).lean();
  return <FinishAccountForm defaultName={record?.name ?? ""} />;
}

export default function FinishAccountPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Finish your account</h1>
      <p className="mt-2 mb-6 text-ink-muted">Google confirmed your email. We need a few more details before you start.</p>
      <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
        <FinishAccount />
      </Suspense>
    </>
  );
}
