import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/current-user";

import { isWaitingForParent } from "./needs-approval";

/** The warning itself, from data already loaded (testable without a session). */
export function GuardianBannerView() {
  return (
    <section
      role="status"
      aria-labelledby="guardian-banner-title"
      className="mb-6 flex flex-col gap-3 rounded-[18px] border border-warning/40 bg-warning-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex gap-3">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-warning text-lg font-extrabold text-white">
          !
        </span>
        <div>
          <h2 id="guardian-banner-title" className="font-extrabold text-warning">
            A parent or guardian needs to approve your account
          </h2>
          <p className="mt-1 text-ink">
            Because you&apos;re under 18, you can&apos;t pay, upload documents, book sessions or join internships until they do. Free content works in the
            meantime.
          </p>
        </div>
      </div>
      <Link href="/guardian" className={`${buttonClassName({ variant: "primary" })} shrink-0 no-underline`}>
        Ask a parent or guardian
      </Link>
    </section>
  );
}

/** AUTH-08: warns an under-18 student that a parent or guardian still has to approve. Render inside Suspense. */
export async function GuardianBanner() {
  const user = await getCurrentUser();
  if (!isWaitingForParent(user?.status)) return null;
  return <GuardianBannerView />;
}
