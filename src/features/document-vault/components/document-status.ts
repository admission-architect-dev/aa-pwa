import type { StatusTone } from "@/components/ui/status-pill";

/** Review wording as before the redesign; the tone only adds colour to the same word. */
const REVIEW_LABEL: Record<string, string> = { pending: "Waiting for review", approved: "Approved", rejected: "Needs a new upload", not_needed: "Uploaded" };
const REVIEW_TONE: Record<string, StatusTone> = { pending: "warning", approved: "success", rejected: "danger", not_needed: "neutral" };

/** Status word and colour for one checklist slot: "Missing" for a required slot with nothing uploaded. */
export function slotStatus(uploaded: boolean, review: string | null, required: boolean): { label: string; tone: StatusTone } {
  if (!uploaded) return required ? { label: "Missing", tone: "danger" } : { label: "Not uploaded", tone: "neutral" };
  const key = review ?? "pending";
  return { label: REVIEW_LABEL[key] ?? "Waiting for review", tone: REVIEW_TONE[key] ?? "warning" };
}
