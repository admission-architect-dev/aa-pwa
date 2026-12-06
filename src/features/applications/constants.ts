/** SRD 4.12 (APP-01) choices. */
export const APPLICATION_STATUSES = [
  "planning",
  "documents_pending",
  "ready",
  "submitted",
  "interview",
  "offer_conditional",
  "offer_unconditional",
  "rejected",
  "withdrawn",
  "enrolled",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  planning: "Planning",
  documents_pending: "Documents pending",
  ready: "Ready to submit",
  submitted: "Submitted",
  interview: "Interview",
  offer_conditional: "Conditional offer",
  offer_unconditional: "Unconditional offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  enrolled: "Enrolled",
};

/** Deadline reminders only make sense before the application is sent (APP-03). */
export const BEFORE_SUBMISSION: ApplicationStatus[] = ["planning", "documents_pending", "ready"];

export const ROUTES = ["direct", "ucas", "common_app", "other"] as const;
export type ApplicationRoute = (typeof ROUTES)[number];
export const ROUTE_LABELS: Record<ApplicationRoute, string> = { direct: "Direct", ucas: "UCAS", common_app: "Common App", other: "Other" };

/** APP-03: days before the deadline. */
export const REMINDER_DAYS = [30, 14, 7, 1] as const;

export const CHECKLIST_STATUSES = ["missing", "uploaded", "approved"] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

export const MAX_APPLICATIONS = 30;

/** Applications page tiles (and the dashboard's counts, so they always agree): Planning, Documents pending, Submitted, Offers. */
export function summaryCounts(statuses: readonly ApplicationStatus[]): { label: string; value: number }[] {
  const count = (...wanted: ApplicationStatus[]) => statuses.filter((status) => wanted.includes(status)).length;
  return [
    { label: "Planning", value: count("planning", "ready") },
    { label: "Documents pending", value: count("documents_pending") },
    { label: "Submitted", value: count("submitted", "interview") },
    { label: "Offers", value: count("offer_conditional", "offer_unconditional", "enrolled") },
  ];
}
