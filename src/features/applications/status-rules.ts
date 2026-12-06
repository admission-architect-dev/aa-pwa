import { type ApplicationStatus, BEFORE_SUBMISSION, STATUS_LABELS } from "./constants";

/**
 * QA #20: the order a student may move an application through (owner-approved
 * rules, 2026-12-06; the SRD lists the statuses but no transitions). Counsellors
 * and assigned mentors aren't held to these, so they can correct real-world
 * mistakes and add older applications; every change is still in the history.
 */
const FINAL: ReadonlySet<ApplicationStatus> = new Set(["enrolled", "rejected", "withdrawn"]);
const OFFERS: ApplicationStatus[] = ["offer_conditional", "offer_unconditional"];
const AFTER_SUBMISSION: ApplicationStatus[] = ["submitted", "interview", ...OFFERS];

/** Where each later status may be reached from (forward, or one step back). */
const REACHABLE_FROM: Partial<Record<ApplicationStatus, ApplicationStatus[]>> = {
  submitted: [...BEFORE_SUBMISSION, "interview"],
  interview: ["submitted", "offer_conditional"],
  offer_conditional: ["submitted", "interview", "offer_unconditional"],
  offer_unconditional: ["submitted", "interview", "offer_conditional"],
  rejected: AFTER_SUBMISSION,
  enrolled: OFFERS,
};

/** What an application started before the tracker may begin at (never Enrolled). */
const IMPORT_STARTS: ApplicationStatus[] = [...BEFORE_SUBMISSION, "submitted", "interview", ...OFFERS];

export type StatusChange = {
  /** null when the application is being added. */
  from: ApplicationStatus | null;
  to: ApplicationStatus;
  /** Added as "started before the tracker". */
  imported: boolean;
  /** Every checklist item has a file uploaded (approved or not). */
  documentsUploaded: boolean;
};

const DOCUMENTS_FIRST = "Upload every document on the checklist before marking this ready or submitted.";

/** Why a student can't make this status change, or null if they can. */
export function studentStatusProblem({ from, to, imported, documentsUploaded }: StatusChange): string | null {
  if (from === to) return null;
  const pre = (status: ApplicationStatus) => BEFORE_SUBMISSION.includes(status);

  if (from === null) {
    if (!(imported ? IMPORT_STARTS : BEFORE_SUBMISSION).includes(to)) {
      return imported
        ? "An earlier application can start at most at an offer. Ask your counsellor to mark it enrolled."
        : `A new application starts at ${STATUS_LABELS.planning}, ${STATUS_LABELS.documents_pending} or ${STATUS_LABELS.ready}.`;
    }
    return to === "ready" && !documentsUploaded ? DOCUMENTS_FIRST : null;
  }

  if (FINAL.has(from)) return `This application is ${STATUS_LABELS[from].toLowerCase()}. Ask your counsellor if it needs changing.`;
  if (to === "withdrawn") return null;
  if (pre(from) && pre(to)) return to === "ready" && !documentsUploaded ? DOCUMENTS_FIRST : null;
  if (pre(to)) return from === "submitted" && to === "ready" ? null : "Move it back one step at a time.";

  const allowed = REACHABLE_FROM[to] ?? [];
  if (!allowed.includes(from)) {
    if (to === "enrolled") return "An application can be marked enrolled only after an offer.";
    if (OFFERS.includes(to) || to === "rejected") return "Mark the application submitted before recording a decision.";
    return pre(from) ? "Mark the application submitted first." : "Move it back one step at a time.";
  }
  return pre(from) && !documentsUploaded ? DOCUMENTS_FIRST : null;
}
