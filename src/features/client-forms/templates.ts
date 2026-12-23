/**
 * Client forms signed in the app (replaces "download, sign and re-upload").
 * Wording is the business's own (Client Form 01 and 02, supplied 2026-11-28).
 * A template is never edited in place: a wording change is a new version, and
 * forms already signed keep the version they were signed on (R100).
 */

export type FormField = {
  key: string;
  label: string;
  required: boolean;
  /** Max characters after trimming. */
  max: number;
  /** Shown only when the form needs a parent or guardian (student under 18). */
  guardianOnly?: boolean;
  /** Filled from the student's account when the form opens. */
  prefill?: "name" | "email" | "phone";
  /** e.g. "date" renders a date picker; the server checks the format. */
  input?: "text" | "email" | "tel" | "date";
};

export type FormChoice = { key: string; label: string; fee: string; payment: string; detailLabel?: string };

export type FormConsent = { key: string; label: string; required: boolean };

export type FormBlock = { heading: string; paragraphs?: readonly string[]; bullets?: readonly string[] };

export type ClientFormTemplate = {
  key: "data-protection-consent" | "client-service-agreement";
  version: number;
  formNumber: string;
  title: string;
  summary: string;
  intro: string;
  fields: readonly FormField[];
  /** Pick exactly one (the agreement's programme). */
  choice?: { heading: string; note: string; options: readonly FormChoice[] };
  blocks: readonly FormBlock[];
  consents: readonly FormConsent[];
  /** Admission Architect staff countersign after the client (and guardian). */
  needsStaffSignature: boolean;
  /** Text still waiting for the business to confirm; shown highlighted (R100). */
  toBeConfirmed: readonly string[];
};

const studentDetails: readonly FormField[] = [
  { key: "firstName", label: "First name (as on passport)", required: true, max: 80 },
  { key: "familyName", label: "Family name (as on passport)", required: true, max: 80 },
  { key: "dateOfBirth", label: "Date of birth", required: true, max: 10, input: "date" },
  { key: "nationality", label: "Nationality", required: true, max: 60 },
  { key: "email", label: "Email", required: true, max: 254, prefill: "email", input: "email" },
  { key: "phone", label: "Phone / WhatsApp", required: true, max: 30, prefill: "phone", input: "tel" },
  { key: "residence", label: "City and country of residence", required: true, max: 120 },
  { key: "institution", label: "Current school or university", required: false, max: 160 },
  { key: "qualification", label: "Current or last qualification", required: false, max: 160 },
  { key: "intendedStudy", label: "Intended level and start (e.g. Master’s, Sept 2027)", required: false, max: 120 },
  { key: "destinations", label: "Preferred destinations and subjects", required: false, max: 300 },
  { key: "gender", label: "Gender (optional): Male, Female or Prefer not to say", required: false, max: 20 },
  { key: "guardianName", label: "Parent or guardian: full name", required: true, max: 120, guardianOnly: true },
  { key: "guardianRelationship", label: "Parent or guardian: relationship to student", required: true, max: 60, guardianOnly: true },
  { key: "guardianEmail", label: "Parent or guardian: email", required: true, max: 254, guardianOnly: true, input: "email" },
  { key: "guardianPhone", label: "Parent or guardian: phone / WhatsApp", required: true, max: 30, guardianOnly: true, input: "tel" },
];

export const DATA_PROTECTION_CONSENT: ClientFormTemplate = {
  key: "data-protection-consent",
  version: 1,
  formNumber: "Client Form 01",
  title: "Data Protection and Consent Form",
  summary: "How we collect, use, share and protect your personal information.",
  intro:
    "To advise you and support your applications, we need some of your personal details. This form explains what we collect, why we need it, who we share it with and the rights you have. We handle your data in line with the principles of the UK GDPR and the EU GDPR, and the data protection laws that apply where you live. We never sell your personal data.",
  fields: studentDetails,
  blocks: [
    {
      heading: "Why we use your data",
      bullets: [
        "Advising on universities, courses and scholarships",
        "Preparing and submitting your applications",
        "Coaching on statements, essays and interviews",
        "Reviewing and preparing your visa file, if you ask us to",
        "Invoices, receipts and keeping you updated",
      ],
    },
    {
      heading: "Who we share it with",
      bullets: [
        "Universities and application systems (such as UCAS or the Common App)",
        "Admissions and English test providers",
        "Scholarship and funding bodies",
        "Visa authorities and visa centres, only when you ask",
        "Our own team members working on your case",
      ],
    },
    {
      heading: "How we keep it",
      paragraphs: [
        "Your documents are stored in a secure client folder that only the people working on your case can open. We keep your file for 12 months after your case closes, then delete passport, bank and income documents.",
      ],
    },
    {
      heading: "Your rights",
      paragraphs: [
        "You can ask to see, correct or delete your data, stop marketing messages, or withdraw your consent at any time. Email info@theadmissionarchitect.com. Withdrawing consent may stop us from continuing your applications.",
      ],
    },
  ],
  consents: [
    { key: "useData", required: true, label: "I agree that The Admission Architect may use my personal data, as described above, to provide the services I have signed up for." },
    {
      key: "shareData",
      required: true,
      label:
        "I authorise The Admission Architect to share my information with universities, application systems, test providers, scholarship bodies and, when I ask for visa support, visa authorities, for the purpose of my applications.",
    },
    { key: "updates", required: false, label: "I would like to receive updates about seminars, scholarships and programmes by email or WhatsApp. I can unsubscribe at any time." },
    {
      key: "anonymousResults",
      required: false,
      label: "The Admission Architect may mention my results without my name or photo in its marketing. Using my name, photo or story needs my separate written permission.",
    },
  ],
  needsStaffSignature: false,
  toBeConfirmed: [],
};

export const REGISTERED_BUSINESS_TBC = "[registered business name and address to be confirmed]";
export const REFUND_TERMS_TBC = "[refund terms to be confirmed]";
export const GOVERNING_LAW_TBC = "[governing law and courts to be confirmed]";

/** Version 1. People have signed this wording: never edit it (a test checks its fingerprint). */
export const CLIENT_SERVICE_AGREEMENT_V1 = {
  key: "client-service-agreement",
  version: 1,
  formNumber: "Client Form 02",
  title: "Client Service Agreement",
  summary: "What we will do, what we ask of you, and how fees work.",
  intro: `This agreement is between The Admission Architect (“we”, “us”), ${REGISTERED_BUSINESS_TBC}, and the client named below (“you”). If the student is under 18, a parent or guardian signs on their behalf and is responsible for payment.`,
  fields: [
    { key: "studentName", label: "Student’s full name", required: true, max: 160, prefill: "name" },
    { key: "studentContact", label: "Student’s email and phone", required: true, max: 300 },
    { key: "payerName", label: "Parent, guardian or payer name (if someone else pays)", required: false, max: 160 },
    { key: "payerContact", label: "Payer’s email and phone", required: false, max: 300 },
  ],
  choice: {
    heading: "Programme and fee",
    note: "USD prices apply to students outside Pakistan. Extra Signature applications: PKR 45,000 / $160 each, or PKR 70,000 / $250 each for the USA. The programme info pack for the chosen service forms part of this agreement.",
    options: [
      { key: "blueprint", label: "Blueprint Visa Review", fee: "PKR 20,000 / $75", payment: "In full at booking; credited in full if you continue with Signature Admissions" },
      {
        key: "signature",
        label: "Signature Admissions",
        fee: "As per the package in the current info pack",
        payment: "40% at sign-up · 30% before the first submission · 30% when the first offer arrives",
        detailLabel: "Package and fee",
      },
      { key: "architect-2y", label: "The Architect Programme, 2-Year", fee: "PKR 800,000 / $2,850", payment: "8 quarterly payments of PKR 100,000, in advance" },
      { key: "architect-1y", label: "The Architect Programme, 1-Year", fee: "PKR 450,000 / $1,600", payment: "4 quarterly payments of PKR 112,500, in advance" },
      { key: "internships", label: "Virtual Internships", fee: "PKR 30,000 / $110 per course", payment: "In full at booking", detailLabel: "Course" },
    ],
  },
  blocks: [
    {
      heading: "What we will do",
      bullets: [
        "Deliver the services listed for your programme in its info pack, through a named Case Owner.",
        "Give honest, independent advice based on your goals, record and budget.",
        "Take tuition fees, deadlines and visa rules from official sources, checked at the time.",
        "Reply to your messages within 24 hours on working days, and update you at least every 2 weeks.",
        "Keep your information confidential, as set out in our Data Protection and Consent Form.",
      ],
    },
    {
      heading: "What we ask of you",
      bullets: [
        "Give us accurate, genuine and complete information and documents, on time.",
        "Write your own statements and essays. We coach and give feedback; the words and experiences must be yours.",
        "Attend booked sessions, or give at least 24 hours’ notice to rearrange.",
        "Tell us about any other adviser or agent working on the same applications.",
        "Pay fees on the dates agreed.",
      ],
    },
    {
      heading: "Fees and payment",
      bullets: [
        "Work starts once the first payment is received. Every payment gets a written receipt the same day.",
        "If a payment is 7 days late we send a reminder; at 14 days we pause the service until it is paid.",
        "Our fees do not include costs charged by others, such as university application fees, UCAS or Common App fees, test fees, visa fees, the health surcharge, translations, couriers or travel.",
      ],
    },
    {
      heading: "No guarantees",
      paragraphs: [
        "Admission, scholarship and visa decisions are made only by universities, funding bodies and governments. We will do everything this agreement sets out to give you the strongest chance, but we do not and cannot guarantee any outcome. Fees are for our advice and work, not for a result.",
      ],
    },
    {
      heading: "Honesty and integrity",
      paragraphs: [
        "We will never create, alter or submit false documents or information, and we will not help anyone else do so. If we find that information you gave us is false, we may end this agreement straight away, and fees for work already done are not refunded.",
      ],
    },
    {
      heading: "Cancellation and refunds",
      bullets: [
        "Virtual Internships: if a cohort does not reach 25 students and does not run, you get a full refund or a place in the next cohort.",
        "Blueprint Visa Review: the fee is credited in full against Signature Admissions if you continue.",
        `All other refunds: ${REFUND_TERMS_TBC}`,
      ],
    },
    {
      heading: "Ending the agreement",
      paragraphs: [
        "Either side can end this agreement by writing to the other. Fees for any stage or quarter already started remain due. This agreement ends on its own when the services for your programme are complete.",
      ],
    },
    {
      heading: "Liability and law",
      paragraphs: [
        `We are not responsible for decisions or rule changes by universities, funding bodies or governments, or for missed deadlines caused by late or missing documents from you. Our total liability under this agreement is limited to the fees you have paid us. This agreement is governed by ${GOVERNING_LAW_TBC}.`,
      ],
    },
  ],
  consents: [{ key: "agree", required: true, label: "I have read this agreement, including the programme info pack for my chosen service, and I agree to it." }],
  needsStaffSignature: true,
  toBeConfirmed: [REGISTERED_BUSINESS_TBC, REFUND_TERMS_TBC, GOVERNING_LAW_TBC],
} satisfies ClientFormTemplate;

/**
 * Version 2 (2026-12-23): version 1 with a new Virtual Internships price (120 USD for every
 * student) and its payment note. Every other word is the same, including the three
 * placeholders still to be confirmed.
 */
export const CLIENT_SERVICE_AGREEMENT: ClientFormTemplate = {
  ...CLIENT_SERVICE_AGREEMENT_V1,
  version: 2,
  choice: {
    ...CLIENT_SERVICE_AGREEMENT_V1.choice,
    note: "USD prices apply to students outside Pakistan, except Virtual Internships, which cost 120 USD for all students. Extra Signature applications: PKR 45,000 / $160 each, or PKR 70,000 / $250 each for the USA. The programme info pack for the chosen service forms part of this agreement. If you pay for a Virtual Internship in Pakistani rupees, the amount is worked out at the bank exchange rate on the day of payment.",
    options: CLIENT_SERVICE_AGREEMENT_V1.choice.options.map((option) => (option.key === "internships" ? { ...option, fee: "120 USD per course" } : option)),
  },
};

/** The current version of each form: what new signers read and sign. */
export const CLIENT_FORM_TEMPLATES = [DATA_PROTECTION_CONSENT, CLIENT_SERVICE_AGREEMENT] as const;

/** Earlier versions, kept so forms signed on them still open, download and take the remaining signatures. */
const EARLIER_TEMPLATES: readonly ClientFormTemplate[] = [CLIENT_SERVICE_AGREEMENT_V1];

export type ClientFormKey = ClientFormTemplate["key"];

export const CLIENT_FORM_KEYS = CLIENT_FORM_TEMPLATES.map((t) => t.key) as [ClientFormKey, ...ClientFormKey[]];

/** The current version of a form, or the exact version asked for. */
export function templateFor(key: string, version?: number): ClientFormTemplate | null {
  if (version === undefined) return CLIENT_FORM_TEMPLATES.find((t) => t.key === key) ?? null;
  return [...CLIENT_FORM_TEMPLATES, ...EARLIER_TEMPLATES].find((t) => t.key === key && t.version === version) ?? null;
}

/** The fields this student fills in: guardian fields only for under-18s. */
export function fieldsFor(template: ClientFormTemplate, minor: boolean): FormField[] {
  return template.fields.filter((field) => minor || !field.guardianOnly);
}
