import { GuardianInviteForm } from "./guardian-invite-form";

/**
 * AUTH-08 /guardian body. Only students still waiting for approval see the ask and the form;
 * everyone else sees one line saying they don't need it.
 */
export function GuardianApprovalView({ waiting }: { waiting: boolean }) {
  if (!waiting) return <p className="text-ink-muted">Your account doesn&apos;t need a parent&apos;s approval.</p>;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg text-ink-muted">Ask a parent or guardian to approve your account.</p>
      <p className="max-w-prose text-ink">
        Because you&apos;re under 18, a parent or guardian needs to approve your account before you can pay, upload documents, book sessions or join
        internships. You can use free content in the meantime. Enter their email and we&apos;ll send them a link.
      </p>
      <GuardianInviteForm />
    </div>
  );
}
