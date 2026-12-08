import Link from "next/link";

/** AUTH-08: an under-18 account still waiting for a parent's or guardian's approval. */
export function isWaitingForParent(status: string | null | undefined): boolean {
  return status === "pending_guardian_consent";
}

export const NEEDS_APPROVAL = "Needs a parent's approval first";

/**
 * Shown next to an action a waiting account can't use yet (uploads, photo, applying, booking,
 * paying). The action itself is disabled up front; the server still refuses it (assertGuardianConsent).
 * Give the disabled control `aria-describedby={id}` so the reason is read with it.
 */
export function NeedsApprovalNote({ id, className = "" }: { id: string; className?: string }) {
  return (
    <p id={id} className={`flex flex-wrap items-center gap-x-2 text-sm font-semibold text-warning ${className}`}>
      <span aria-hidden="true">◷</span>
      <span>{NEEDS_APPROVAL}.</span>
      <Link href="/guardian" className="inline-flex min-h-11 items-center font-bold text-link underline">
        Ask a parent or guardian
      </Link>
    </p>
  );
}
