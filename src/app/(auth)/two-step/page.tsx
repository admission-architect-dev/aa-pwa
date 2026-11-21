import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { TwoStepSetup } from "@/features/auth/components/two-step-setup";
import { TwoStepVerifyForm } from "@/features/auth/components/two-step-verify-form";
import { getCurrentMfaPendingUser } from "@/lib/auth/current-user";
import { MfaFactorModel } from "@/lib/auth/mfa.model";

export const metadata: Metadata = {
  title: "Two-step login",
  robots: { index: false, follow: false },
};

/** RBAC-04: only an Admin/Super Admin who just passed the password step sees this. */
async function TwoStep() {
  const user = await getCurrentMfaPendingUser();
  if (!user) redirect("/login");
  const factor = await MfaFactorModel.findById(user.id).select({ enabledAt: 1 }).lean();
  if (factor?.enabledAt) {
    return (
      <>
        <p className="mt-2 mb-6 text-ink-muted">Your account needs a second step. Enter the code from your authenticator app.</p>
        <TwoStepVerifyForm />
      </>
    );
  }
  return (
    <>
      <p className="mt-2 mb-6 text-ink-muted">Staff accounts need two-step login. Set it up once; it takes about a minute.</p>
      <TwoStepSetup />
    </>
  );
}

export default function TwoStepPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Two-step login</h1>
      <Suspense fallback={<p className="mt-2 text-ink-muted">Loading…</p>}>
        <TwoStep />
      </Suspense>
    </>
  );
}
