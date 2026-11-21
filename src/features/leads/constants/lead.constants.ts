/** SRD LEAD-01 enums. */
export const LEAD_DESTINATIONS = ["UK", "US", "Canada", "Australia", "Europe", "Other"] as const;
export type LeadDestination = (typeof LEAD_DESTINATIONS)[number];

export const LEAD_LEVELS = ["Bachelors", "Masters", "PhD"] as const;
export type LeadLevel = (typeof LEAD_LEVELS)[number];

export const LEAD_SOURCES = ["enquiry", "waitlist", "ielts_sample"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/** SRD 4.3: new → contacted → qualified → converted, or lost (reason required). */
export const LEAD_STATUSES = ["new", "contacted", "qualified", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_TRANSITIONS: Readonly<Record<LeadStatus, readonly LeadStatus[]>> = {
  new: ["contacted", "lost"],
  contacted: ["qualified", "lost"],
  qualified: ["converted", "lost"],
  converted: [],
  lost: [],
};

export const LEAD_ACTIVITY_TYPES = [
  "submitted",
  "resubmitted",
  "reopened",
  "status_changed",
  "sla_alert",
  "unsubscribed",
  "converted",
  "sample_completed",
] as const;
export type LeadActivityType = (typeof LEAD_ACTIVITY_TYPES)[number];

/** LEAD-01: public submissions per IP per hour. */
export const LEAD_SUBMIT_LIMIT_PER_HOUR = 5;
/** LEAD-02: a repeat within this many days merges into the existing lead. */
export const LEAD_DEDUPE_DAYS = 30;
/** SRD 4.3: first response is due this long after submission. */
export const LEAD_SLA_HOURS = 24;
/** SRD 4.3: leads still new after this long alert the Admins. */
export const LEAD_ALERT_AFTER_HOURS = 20;
