/** SRD 4.11 (VINT) state machines and choices. */
export const PARTNER_STATUSES = ["applied", "under_review", "approved", "rejected", "suspended"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export const PROGRAMME_STATUSES = ["draft", "in_review", "published", "in_progress", "completed", "cancelled"] as const;
export type ProgrammeStatus = (typeof PROGRAMME_STATUSES)[number];

export const APPLICATION_STATUSES = ["submitted", "shortlisted", "interview", "offered", "accepted", "enrolled", "rejected", "withdrawn", "expired", "waitlisted"] as const;
export type InternApplicationStatus = (typeof APPLICATION_STATUSES)[number];
/** States a partner or admin can move an application between before an offer. */
export const PRE_OFFER: InternApplicationStatus[] = ["submitted", "shortlisted", "interview", "waitlisted"];
/** Any pre-enrolment state can end in rejected or withdrawn. */
export const PRE_ENROLMENT: InternApplicationStatus[] = ["submitted", "shortlisted", "interview", "offered", "accepted", "waitlisted"];

export const ENROLMENT_STATUSES = ["enrolled", "active", "completed", "incomplete", "withdrawn", "removed"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const SUBMISSION_STATUSES = ["submitted", "under_review", "accepted", "revision_requested", "resubmitted", "rejected"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const FIELDS = {
  marketing: "Marketing",
  data: "Data analysis",
  research: "Research",
  software: "Software",
  finance: "Finance",
  law: "Law",
  healthcare: "Healthcare research",
  design: "Design",
  business: "Business",
  other: "Other",
} as const;
export type InternshipField = keyof typeof FIELDS;
export const FIELD_KEYS = Object.keys(FIELDS) as [InternshipField, ...InternshipField[]];

export const DELIVERABLES = ["file", "link", "text"] as const;
export type Deliverable = (typeof DELIVERABLES)[number];

/** VINT-02 limits ([TBC] values from the SRD). */
export const LIMITS = { minWeeks: 2, maxWeeks: 26, minHours: 2, maxHours: 20, minSeats: 1, maxSeats: 500 } as const;

/** VINT-07: printed on the certificate and the verification page. */
export const PLATFORM_AGREEMENT_VERSION = "2026-11";
export const SAFEGUARDING_VERSION = "2026-11";

/** VINT-07/10/12 */
export const PUBLIC_RATING_MIN = 5;
export const MESSAGE_MAX = 5000;
export const MESSAGE_RETENTION_MONTHS = 12;
