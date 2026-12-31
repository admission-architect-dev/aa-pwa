import { z } from "zod";

/**
 * SRD section 7 business rules as configuration (golden rule: [TBC] values are
 * settings, never hard-coded). Defaults are the SRD's proposals; a Super Admin
 * can change them in Admin → Settings. Features read them with getSetting().
 * Adding a key: give it a group, a label, plain-language help and a schema.
 */
export const SETTING_GROUPS = {
  guard: "Spending and kill switches",
  universities: "University finder",
  applications: "Application tracker",
  support: "Support questions",
  bookings: "Mentor sessions",
  payments: "Payments and refunds",
  limits: "Free and premium limits",
  internships: "Internships",
  privacy: "Data retention",
  lab: "Live lab",
} as const;

export type SettingGroup = keyof typeof SETTING_GROUPS;

const wholeNumber = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export const BILLING_CURRENCIES = ["PKR", "USD", "GBP"] as const;

type Definition<TSchema extends z.ZodType> = {
  group: SettingGroup;
  label: string;
  help: string;
  /** Shown after the value, e.g. "hours". */
  unit?: string;
  schema: TSchema;
  default: z.output<TSchema>;
};

function define<TSchema extends z.ZodType>(definition: Definition<TSchema>): Definition<TSchema> {
  return definition;
}

export const SETTINGS = {
  "booking.freeCancelHours": define({
    group: "bookings",
    label: "Free cancel or reschedule window",
    help: "Students can cancel or move a session for free up to this long before it starts.",
    unit: "hours",
    schema: wholeNumber(0, 168),
    default: 24,
  }),
  "booking.maxReschedules": define({
    group: "bookings",
    label: "Reschedules per booking",
    help: "How many times one booking can be moved.",
    schema: wholeNumber(0, 10),
    default: 2,
  }),
  "booking.noShowMinutes": define({
    group: "bookings",
    label: "Student no-show after",
    help: "A student this late counts as a no-show and the session is used.",
    unit: "minutes",
    schema: wholeNumber(5, 60),
    default: 15,
  }),
  "booking.holdMinutes": define({
    group: "bookings",
    label: "Slot hold during payment",
    help: "How long a slot stays reserved while the student pays.",
    unit: "minutes",
    schema: wholeNumber(5, 60),
    default: 10,
  }),
  "booking.creditValidityMonths": define({
    group: "bookings",
    label: "Package session credits expire after",
    help: "Session credits from a package can be used for this long after purchase.",
    unit: "months",
    schema: wholeNumber(1, 36),
    default: 6,
  }),
  "payments.currencies": define({
    group: "payments",
    label: "Billing currencies",
    help: "Currencies students can pay in.",
    schema: z.array(z.enum(BILLING_CURRENCIES)).min(1).max(BILLING_CURRENCIES.length),
    default: ["PKR", "USD"],
  }),
  "payments.digitalRefundDays": define({
    group: "payments",
    label: "Refund window for mock tests and AI premium",
    help: "Digital purchases can be refunded within this many days if less than one full mock was used.",
    unit: "days",
    schema: wholeNumber(0, 60),
    default: 7,
  }),
  "payments.adminRefundLimitPkr": define({
    group: "payments",
    label: "Admin refund limit",
    help: "Refunds above this amount (or its equivalent) need a Super Admin to approve.",
    unit: "PKR",
    schema: wholeNumber(0, 10_000_000),
    default: 25_000,
  }),
  "payments.adminRefundLimitUsd": define({
    group: "payments",
    label: "Admin refund limit (USD)",
    help: "The same limit for orders paid in US dollars.",
    unit: "USD",
    schema: wholeNumber(0, 1_000_000),
    default: 90,
  }),
  "payments.adminRefundLimitGbp": define({
    group: "payments",
    label: "Admin refund limit (GBP)",
    help: "The same limit for orders paid in pounds.",
    unit: "GBP",
    schema: wholeNumber(0, 1_000_000),
    default: 70,
  }),
  "payments.subscriptionGraceDays": define({
    group: "payments",
    label: "Subscription grace period",
    help: "Access continues this long after a subscription period ends, so a late renewal doesn't cut anyone off.",
    unit: "days",
    schema: wholeNumber(0, 30),
    default: 3,
  }),
  "payments.sellerTaxId": define({
    group: "payments",
    label: "NTN printed on invoices",
    help: "Admission Architect's National Tax Number. Leave empty until it is registered.",
    schema: z.string().trim().max(30).regex(/^[A-Za-z0-9-]*$/, "Use letters, numbers and dashes only"),
    default: "",
  }),
  "uni.weightAcademic": define({ group: "universities", label: "Ranking weight: academic fit", help: "How much a student's grades decide the order of results.", unit: "%", schema: wholeNumber(0, 100), default: 40 }),
  "uni.weightBudget": define({ group: "universities", label: "Ranking weight: budget fit", help: "How much staying within budget decides the order.", unit: "%", schema: wholeNumber(0, 100), default: 30 }),
  "uni.weightRanking": define({ group: "universities", label: "Ranking weight: university ranking", help: "How much published rankings decide the order.", unit: "%", schema: wholeNumber(0, 100), default: 20 }),
  "uni.weightIntake": define({ group: "universities", label: "Ranking weight: intake", help: "How much a matching intake decides the order.", unit: "%", schema: wholeNumber(0, 100), default: 10 }),
  "fx.pkrPerUsd": define({ group: "universities", label: "Exchange rate: PKR per US dollar", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 280 }),
  "fx.pkrPerGbp": define({ group: "universities", label: "Exchange rate: PKR per pound", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 355 }),
  "fx.pkrPerEur": define({ group: "universities", label: "Exchange rate: PKR per euro", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 300 }),
  "fx.pkrPerCad": define({ group: "universities", label: "Exchange rate: PKR per Canadian dollar", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 205 }),
  "fx.pkrPerAud": define({ group: "universities", label: "Exchange rate: PKR per Australian dollar", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 185 }),
  // [TBC] starting rates (Dec 2026, approximate); a Super Admin keeps them current.
  "fx.pkrPerAed": define({ group: "universities", label: "Exchange rate: PKR per UAE dirham", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 76 }),
  "fx.pkrPerChf": define({ group: "universities", label: "Exchange rate: PKR per Swiss franc", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 350 }),
  "fx.pkrPerSek": define({ group: "universities", label: "Exchange rate: PKR per Swedish krona", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 29 }),
  "fx.pkrPerNok": define({ group: "universities", label: "Exchange rate: PKR per Norwegian krone", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 27 }),
  "fx.pkrPerDkk": define({ group: "universities", label: "Exchange rate: PKR per Danish krone", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 43 }),
  "fx.pkrPerPln": define({ group: "universities", label: "Exchange rate: PKR per Polish zloty", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 76 }),
  // Starting rates from HMRC's monthly rates for January 2027 (PKR per £1 ÷ currency per £1), read 31 Dec 2026.
  "fx.pkrPerNzd": define({ group: "universities", label: "Exchange rate: PKR per New Zealand dollar", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 148 }),
  "fx.pkrPerMyr": define({ group: "universities", label: "Exchange rate: PKR per Malaysian ringgit", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 100_000), default: 66 }),
  // Small currencies are entered per 100 so the rate stays a whole number.
  "fx.pkrPer100Czk": define({ group: "universities", label: "Exchange rate: PKR per 100 Czech koruna", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 1_000_000), default: 1290 }),
  "fx.pkrPer100Huf": define({ group: "universities", label: "Exchange rate: PKR per 100 Hungarian forint", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 1_000_000), default: 78 }),
  // 5.36 PKR per lira (HMRC, January 2027): rounded to a whole 5 it would be 7% out.
  "fx.pkrPer100Try": define({ group: "universities", label: "Exchange rate: PKR per 100 Turkish lira", help: "Used to compare budgets and fees in different currencies. Update it regularly.", unit: "PKR", schema: wholeNumber(1, 1_000_000), default: 536 }),
  "uni.countries": define({ group: "universities", label: "Countries in the university finder", help: "Two-letter country codes students can pick, e.g. GB, US, CA.", schema: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use two-letter codes")).min(1).max(60), default: ["GB", "US", "CA", "AU", "IE", "DE", "NZ", "MY", "TR", "AE"] }),
  "applications.checklistTypes": define({ group: "applications", label: "Application checklist documents", help: "Document types (keys from the document catalogue) every application checklist starts with. Destination and level rules still apply.", schema: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "Use document type keys like cv")).min(1).max(20), default: ["academic-documents", "personal-statement", "academic-recommendation", "cv", "passport", "ielts-report"] }),
  "support.slaHours": define({ group: "support", label: "Reply time for support questions", help: "Staff are alerted before a question passes this. High-priority questions get half.", unit: "hours", schema: wholeNumber(1, 168), default: 24 }),
  "guard.paidCallsOff": define({ group: "guard", label: "Stop all paid AI and speech calls", help: "Kill switch: AI answers, grading and speech scoring stop within a minute and show 'temporarily unavailable'. Everything else keeps working.", schema: z.boolean(), default: false }),
  "guard.providersOff": define({ group: "guard", label: "Stop one service", help: "Comma-separated: ai, speech. Use to stop one provider while the others keep working.", schema: z.array(z.enum(["ai", "speech"])).max(2), default: [] }),
  "guard.budgetAiUsd": define({ group: "guard", label: "Monthly AI budget", help: "Paid AI calls stop at this, with alerts at 50%, 80% and 100%. Raise it to turn them back on.", unit: "USD", schema: wholeNumber(0, 100_000), default: 50 }),
  "guard.budgetSpeechUsd": define({ group: "guard", label: "Monthly speech budget", help: "Speech transcription stops at this, with alerts at 50%, 80% and 100%.", unit: "USD", schema: wholeNumber(0, 100_000), default: 20 }),
  "guard.budgetEmailUsd": define({ group: "guard", label: "Monthly email budget (alerts only)", help: "Emails are never stopped (people need password resets), but you're alerted at 50%, 80% and 100%.", unit: "USD", schema: wholeNumber(0, 100_000), default: 20 }),
  "limits.speakingFreePerDay": define({
    group: "limits",
    label: "Free Speaking practice per day",
    help: "Free users can practise one Part 2 cue card this many times a day.",
    schema: wholeNumber(0, 20),
    default: 1,
  }),
  "limits.tutorFreePerDay": define({
    group: "limits",
    label: "Free AI tutor uses per day",
    help: "Practice sets or tutor questions a student without premium can ask each day (resets at midnight UTC).",
    schema: wholeNumber(0, 50),
    default: 5,
  }),
  "limits.tutorPerDay": define({
    group: "limits",
    label: "AI tutor uses per day (premium)",
    help: "Practice sets or tutor questions a student with AI assistant premium can ask each day.",
    schema: wholeNumber(0, 200),
    default: 15,
  }),
  "documents.quotaMb": define({
    group: "limits",
    label: "Document storage per student",
    help: "Uploads beyond this are refused until older files are removed.",
    unit: "MB",
    schema: wholeNumber(10, 10_000),
    default: 500,
  }),
  "limits.speakingPerDay": define({
    group: "limits",
    label: "Speaking AI tests per day (premium)",
    help: "How many Speaking AI tests a premium student can take each day.",
    schema: wholeNumber(0, 50),
    default: 3,
  }),
  "internships.offerHours": define({
    group: "internships",
    label: "Offer acceptance window",
    help: "Students must accept an internship offer within this time.",
    unit: "hours",
    schema: wholeNumber(1, 720),
    default: 72,
  }),
  "internships.attendancePercent": define({
    group: "internships",
    label: "Attendance needed to complete",
    help: "Minimum attendance for a certificate (all required tasks must also be accepted).",
    unit: "%",
    schema: wholeNumber(0, 100),
    default: 80,
  }),
  "internships.maxRevisions": define({
    group: "internships",
    label: "Revisions per task",
    help: "How many times a student can resubmit a task after changes are requested.",
    schema: wholeNumber(0, 10),
    default: 2,
  }),
  "privacy.speakingAudioDays": define({
    group: "privacy",
    label: "Keep speaking recordings for",
    help: "Recordings are deleted after this; transcripts and scores stay.",
    unit: "days",
    schema: wholeNumber(1, 365),
    default: 90,
  }),
  "privacy.guestChatDays": define({
    group: "privacy",
    label: "Keep guest assistant chats for",
    help: "Chats from people who aren't signed in.",
    unit: "days",
    schema: wholeNumber(1, 365),
    default: 30,
  }),
  "privacy.userChatMonths": define({
    group: "privacy",
    label: "Keep signed-in assistant chats for",
    unit: "months",
    help: "Students can also delete their own history at any time.",
    schema: wholeNumber(1, 36),
    default: 12,
  }),
  "lab.attendancePercent": define({
    group: "lab",
    label: "Live session attendance threshold",
    help: "Share of a live session a student must be present for it to count.",
    unit: "%",
    schema: wholeNumber(0, 100),
    default: 70,
  }),
  "lab.runIntervalSeconds": define({
    group: "lab",
    label: "Seconds between code runs",
    help: "Each student can run code at most once in this many seconds.",
    unit: "seconds",
    schema: wholeNumber(1, 60),
    default: 3,
  }),
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTINGS)[K]["schema"]>;
export type SettingValues = { [K in SettingKey]: SettingValue<K> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function isSettingKey(value: string): value is SettingKey {
  return Object.hasOwn(SETTINGS, value);
}

export function defaultSettings(): SettingValues {
  return Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].default])) as SettingValues;
}
