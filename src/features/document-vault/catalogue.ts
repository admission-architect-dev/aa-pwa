import type { DocumentFileType } from "@/lib/files/documents";

/**
 * DOC-07 document catalogue (SRD 4.13). These are the defaults; Admins can
 * add types or change these in the database without a release. `rule` decides
 * when a type is on a student's checklist, from their profile.
 */
export const DOCUMENT_SECTIONS = ["Identification", "Academic", "English and tests", "Professional", "Offers", "Visa", "Signed online", "Internships"] as const;
export type DocumentSection = (typeof DOCUMENT_SECTIONS)[number];

export type DocumentRule = {
  /** "required": always on the checklist; "optional": shown but not counted. */
  need: "required" | "optional";
  /** Only for these destinations (ISO codes); empty = any. */
  destinations: string[];
  /** Only for these target levels; empty = any. */
  levels: ("bachelors" | "masters" | "phd")[];
  /** When it's needed, for the student's guidance. */
  stage: string;
};

export type DocumentTypeDefinition = {
  key: string;
  title: string;
  section: DocumentSection;
  sensitivity: "standard" | "high";
  rule: DocumentRule;
  allowed: DocumentFileType[];
  maxMb: number;
  /** How many of this type (e.g. two recommendation letters). */
  slots: number;
  needsApproval: boolean;
  active: boolean;
};

const ANY: DocumentRule = { need: "required", destinations: [], levels: [], stage: "Application" };
const SCANS: DocumentFileType[] = ["pdf", "jpg", "png", "heic"];
const ALL: DocumentFileType[] = ["pdf", "docx", "jpg", "png", "heic"];

const type = (key: string, title: string, section: DocumentSection, sensitivity: "standard" | "high", rule: Partial<DocumentRule>, extra: Partial<DocumentTypeDefinition> = {}): DocumentTypeDefinition => ({
  key,
  title,
  section,
  sensitivity,
  rule: { ...ANY, ...rule },
  allowed: SCANS,
  maxMb: 10,
  slots: 1,
  needsApproval: true,
  active: true,
  ...extra,
});

export const DEFAULT_DOCUMENT_TYPES: DocumentTypeDefinition[] = [
  type("passport", "Passport", "Identification", "high", {}),
  type("national-id", "National ID", "Identification", "high", {}),
  type("proof-of-address", "Proof of Address", "Identification", "high", {}),
  type("photo", "Passport Photograph", "Identification", "standard", { stage: "Visa stage" }, { allowed: ["jpg", "png"] }),
  type("birth-certificate", "Birth Certificate", "Identification", "high", { need: "optional", stage: "Visa stage, where required" }),
  type("academic-documents", "Academic Documents", "Academic", "standard", {}, { slots: 5 }),
  type("predicted-grades", "Predicted Grades", "Academic", "standard", { need: "optional", stage: "If still studying" }),
  type("college-documents", "College Documents", "Academic", "standard", { need: "optional", stage: "Where applicable" }),
  type("academic-recommendation", "Academic Recommendation", "Academic", "standard", {}, { slots: 2, allowed: ["pdf", "docx"] }),
  type("personal-statement", "Personal Statement", "Academic", "standard", {}, { allowed: ["pdf", "docx"] }),
  type("ielts-report", "IELTS Report", "English and tests", "standard", { need: "optional", stage: "One English test unless waived" }),
  type("english-test-report", "English Test Report", "English and tests", "standard", { need: "optional", stage: "TOEFL, PTE or Duolingo instead of IELTS" }),
  type("admissions-test-report", "Admissions Test Report", "English and tests", "standard", { need: "optional", stage: "GRE, GMAT, SAT, LNAT or UCAT where a programme asks" }),
  type("cv", "CV", "Professional", "standard", {}, { allowed: ["pdf", "docx"] }),
  type("experience-letter", "Experience Letter", "Professional", "standard", { need: "optional", stage: "Optional" }, { slots: 3 }),
  type("professional-recommendation", "Professional Recommendation", "Professional", "standard", { need: "optional", stage: "Optional" }, { slots: 2 }),
  type("offer-letter", "Offer Letter", "Offers", "standard", { need: "optional", stage: "As offers arrive" }, { slots: 5, needsApproval: false }),
  type("deposit-receipt", "Deposit Receipt", "Offers", "standard", { need: "optional", stage: "After accepting an offer" }, { slots: 3, needsApproval: false }),
  type("cas", "CAS", "Visa", "standard", { destinations: ["GB"], stage: "UK visa stage" }),
  type("i20", "I-20", "Visa", "standard", { destinations: ["US"], stage: "US visa stage" }),
  type("coe", "Confirmation of Enrolment", "Visa", "standard", { destinations: ["AU"], stage: "Australian visa stage" }),
  type("loa", "Letter of Acceptance", "Visa", "standard", { destinations: ["CA"], stage: "Canadian study permit stage" }),
  type("bank-statement", "Bank Statement", "Visa", "high", { stage: "Visa stage" }, { slots: 3 }),
  type("financial-affidavit", "Affidavit of Financial Support", "Visa", "high", { need: "optional", stage: "If sponsored" }),
  type("sponsor-income", "Sponsor ID and Income Proof", "Visa", "high", { need: "optional", stage: "If sponsored" }, { slots: 3 }),
  type("tb-certificate", "TB Test Certificate", "Visa", "high", { destinations: ["GB"], stage: "UK visa (applicants from listed countries, including Pakistan)" }),
  type("visa-refusal", "Previous Visa Refusal Letter", "Visa", "high", { need: "optional", stage: "If any" }, { slots: 3 }),
  type("representation-form", "Representation Form", "Signed online", "standard", { stage: "Before applications are submitted" }, { allowed: ["pdf"] }),
  type("internship-submission", "Internship Submission", "Internships", "standard", { need: "optional", stage: "Per programme task" }, { allowed: ALL, maxMb: 25, slots: 20, needsApproval: false }),
];

/** DOC-07: is a type on this student's checklist, given their targets? */
export function appliesTo(definition: DocumentTypeDefinition, profile: { destinations: string[]; level: string | null }): boolean {
  if (!definition.active) return false;
  if (definition.rule.destinations.length > 0 && !definition.rule.destinations.some((country) => profile.destinations.includes(country))) return false;
  if (definition.rule.levels.length > 0 && (!profile.level || !(definition.rule.levels as string[]).includes(profile.level))) return false;
  return true;
}
