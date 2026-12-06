import clsx from "clsx";

import type { LeadLevel, LeadSource, LeadStatus } from "../constants/lead.constants";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/** Staff work from Lahore, so lead times are shown in Pakistan time. */
export function formatLeadDate(value: string): string {
  return dateFormat.format(new Date(value));
}

/** Words for each lead source (QA #32: never the raw code, e.g. "ielts_sample"). */
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  enquiry: "Enquiry",
  waitlist: "Waitlist",
  ielts_sample: "IELTS sample",
};

export const leadSourceLabel = (source: string): string => LEAD_SOURCE_LABELS[source as LeadSource] ?? source;

/** Stored levels ("Masters") shown with the app's usual wording ("Master's"). */
const LEAD_LEVEL_LABELS: Record<LeadLevel, string> = { Bachelors: "Bachelor's", Masters: "Master's", PhD: "PhD" };

export function leadLevelLabel(level: string | null): string | null {
  return level === null ? null : (LEAD_LEVEL_LABELS[level as LeadLevel] ?? level);
}

const STATUS_CLASSES: Record<LeadStatus, string> = {
  new: "bg-accent-soft text-ink",
  contacted: "bg-brand-soft text-brand-strong",
  qualified: "bg-brand-soft text-brand-strong",
  converted: "bg-brand text-on-brand",
  lost: "bg-canvas text-ink-muted",
};

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return <span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize", STATUS_CLASSES[status])}>{status}</span>;
}
