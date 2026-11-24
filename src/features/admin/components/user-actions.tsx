"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { restoreAccount } from "@/features/profiles/server/actions";

import { changeUserRole, resetUserTwoStep, setUserStatus } from "../server/actions";

type Message = { tone: "error" | "success"; text: string } | null;
type Result = { ok: true } | { ok: false; error: { message: string; details: { message: string }[] } };

function useRun() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<Result>, success: string) =>
    startTransition(async () => {
      const result = await work();
      setMessage(result.ok ? { tone: "success", text: success } : { tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      router.refresh();
    });
  return { message, pending, run };
}

const ROLES = ["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"];

/** ADM: account actions. The server checks every permission again and audits each change. */
export function UserActions({ userId, status, role, canAssignRoles, pendingDeletion }: { userId: string; status: string; role: string; canAssignRoles: boolean; pendingDeletion: boolean }) {
  const { message, pending, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-6">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      {pendingDeletion ? (
        <div>
          <p className="mb-2">This account asked to be deleted. You can restore it before the erase date if the person asks.</p>
          <Button variant="secondary" disabled={pending} onClick={() => run(() => restoreAccount({ userId }), "Account restored.")}>Restore account</Button>
        </div>
      ) : null}
      {status === "suspended" || ["active", "pending_guardian_consent", "pending_profile"].includes(status) ? (
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            run(() => setUserStatus({ userId, status: status === "suspended" ? "active" : "suspended", reason }), status === "suspended" ? "Reactivated." : "Suspended and signed out everywhere.");
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <label className={LABEL_CLASS}>Reason<input value={reason} onChange={(event) => setReason(event.target.value)} required minLength={5} maxLength={500} className={`${inputClassName()} w-72`} /></label>
          <Button type="submit" variant={status === "suspended" ? "primary" : "secondary"} disabled={pending}>{status === "suspended" ? "Reactivate" : "Suspend"}</Button>
        </form>
      ) : null}
      {canAssignRoles ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className={LABEL_CLASS}>
            Role
            <select defaultValue={role} onChange={(event) => run(() => changeUserRole({ userId, role: event.target.value }), "Role changed. They've been signed out.")} disabled={pending} className={inputClassName()}>
              {ROLES.map((option) => <option key={option} value={option}>{option.replace("_", " ")}</option>)}
            </select>
          </label>
          <Button variant="ghost" disabled={pending} onClick={() => run(() => resetUserTwoStep({ userId }), "Two-step reset. They'll set it up again at their next sign-in.")}>Reset two-step sign-in</Button>
        </div>
      ) : null}
    </div>
  );
}
