import Link from "next/link";

import { getCurrentUser } from "@/lib/auth/current-user";

/** AUTH-08: reminds an under-18 student that a parent or guardian still has to approve. Render inside Suspense. */
export async function GuardianBanner() {
  const user = await getCurrentUser();
  if (user?.status !== "pending_guardian_consent") return null;
  return (
    <div role="status" className="mb-6 rounded-lg bg-brand-soft px-4 py-3 text-sm text-ink">
      Because you&apos;re under 18, a parent or guardian needs to approve your account before you can pay, upload documents, book sessions or join
      internships. <Link href="/guardian">Ask them now</Link>
    </div>
  );
}
