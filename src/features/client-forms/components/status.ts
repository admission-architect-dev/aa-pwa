import type { ClientFormStatus } from "../server/client-form.model";

const STATUS_LABEL: Record<ClientFormStatus, string> = {
  awaiting_guardian: "Waiting for a parent or guardian to sign",
  awaiting_staff: "Waiting for Admission Architect to countersign",
  completed: "Signed by everyone",
};

/** The status as people read it: a started form whose wording has blanks is paused (R149). */
export function statusLabel(form: { status: ClientFormStatus; paused: boolean }): string {
  return form.paused ? "Paused: some of its wording is missing" : STATUS_LABEL[form.status];
}
