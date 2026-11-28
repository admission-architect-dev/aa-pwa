import type { ClientFormStatus } from "../server/client-form.model";

export const STATUS_LABEL: Record<ClientFormStatus, string> = {
  awaiting_guardian: "Waiting for a parent or guardian to sign",
  awaiting_staff: "Waiting for Admission Architect to countersign",
  completed: "Signed by everyone",
};
