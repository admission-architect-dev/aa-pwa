import { pakistanDate } from "@/lib/time/pakistan-date";

/**
 * QA #33: whether the AI assistant uses a live article, and if not, why. Same rule as the
 * assistant itself: kb-index only indexes a live copy with "Use in assistant" ticked and a
 * review date, and kb-retrieve only reads it while the review date is today or later
 * (Pakistan date). Drafts never count.
 */
export type AssistantStatus = "used" | "not_ticked" | "no_review_date" | "review_passed";

export const ASSISTANT_STATUS_LABELS: Readonly<Record<AssistantStatus, string>> = {
  used: "Used by assistant",
  not_ticked: "Not used by assistant: not ticked",
  no_review_date: "Not used by assistant: no review date",
  review_passed: "Not used by assistant: review date passed",
};

export function assistantStatus(live: { useInAssistant?: boolean; reviewDate?: string | null } | null, now: Date): AssistantStatus | null {
  if (!live) return null;
  if (live.useInAssistant !== true) return "not_ticked";
  if (!live.reviewDate) return "no_review_date";
  return live.reviewDate >= pakistanDate(now) ? "used" : "review_passed";
}
