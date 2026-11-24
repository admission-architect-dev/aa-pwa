import { z } from "zod";

/**
 * SRD 4.14 service types. Each has its own form, defined as data so Admins
 * can add types without a release (SVC-04). The same definition renders the
 * form and validates submissions on the server.
 */
export const FIELD_KINDS = ["text", "textarea", "select", "number", "date", "time", "flight"] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export type ServiceField = {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  options: string[];
  min: number | null;
  max: number | null;
  maxLength: number | null;
};

export type ServiceType = {
  key: string;
  title: string;
  description: string;
  /** Needs a quote and payment before work starts. */
  chargeable: boolean;
  /** SVC-03: visa help carries the guidance-only disclaimer. */
  visa: boolean;
  fields: ServiceField[];
  active: boolean;
};

export const VISA_DISCLAIMER =
  "Visa decisions are made only by the government that issues the visa. Our support is guidance, not legal advice, and we can't guarantee any visa outcome.";

/** SVC-01: the airports on the live transfer form. */
export const TRANSFER_AIRPORTS = ["LHR", "LGW", "MAN", "BHX", "EDI", "GLA"];

const field = (name: string, label: string, kind: FieldKind, extra: Partial<ServiceField> = {}): ServiceField => ({ name, label, kind, required: true, options: [], min: null, max: null, maxLength: null, ...extra });

export const DEFAULT_SERVICE_TYPES: ServiceType[] = [
  {
    key: "airport-transfer",
    title: "Airport transfer",
    description: "We meet you at the airport and take you to your accommodation.",
    chargeable: true,
    visa: false,
    active: true,
    fields: [
      field("airport", "Arrival airport", "select", { options: TRANSFER_AIRPORTS }),
      field("flight", "Flight number", "flight"),
      field("arrivalDate", "Arrival date", "date", { min: 0, max: 365 }),
      field("arrivalTime", "Arrival time", "time"),
      field("passengers", "Passengers", "number", { min: 1, max: 10 }),
      field("luggage", "Pieces of luggage", "number", { min: 0, max: 20 }),
      field("address", "Destination address", "textarea", { maxLength: 300 }),
      field("notes", "Special requirements", "textarea", { required: false, maxLength: 1000 }),
    ],
  },
  {
    key: "visa-review",
    title: "Visa document review",
    description: "A counsellor checks your visa documents before you apply.",
    chargeable: true,
    visa: true,
    active: true,
    fields: [
      field("country", "Visa for", "select", { options: ["UK", "US", "Canada", "Australia", "Europe", "Other"] }),
      field("applyBy", "When you plan to apply", "date", { min: 0, max: 365 }),
      field("details", "Anything we should know", "textarea", { required: false, maxLength: 2000 }),
    ],
  },
  {
    key: "accommodation",
    title: "Accommodation help",
    description: "Help finding student accommodation near your university.",
    chargeable: true,
    visa: false,
    active: true,
    fields: [
      field("city", "City", "text", { maxLength: 80 }),
      field("moveIn", "Move-in date", "date", { min: 0, max: 365 }),
      field("budget", "Weekly budget (in local currency)", "number", { min: 0, max: 10_000 }),
      field("details", "Preferences", "textarea", { required: false, maxLength: 2000 }),
    ],
  },
  {
    key: "career-coaching",
    title: "Career coaching",
    description: "One-to-one help with your CV, job search or interviews.",
    chargeable: true,
    visa: false,
    active: true,
    fields: [field("goal", "What would you like help with?", "textarea", { maxLength: 2000 })],
  },
  {
    key: "other",
    title: "Something else",
    description: "Tell us what you need and we'll get back to you.",
    chargeable: false,
    visa: false,
    active: true,
    fields: [field("details", "How can we help?", "textarea", { maxLength: 3000 })],
  },
];

/** Builds the server-side validator for a type's form (SVC-04). Dates are checked against today. */
export function formSchema(type: ServiceType, today: string) {
  const shape: Record<string, z.ZodType> = {};
  for (const item of type.fields) {
    let schema: z.ZodType;
    switch (item.kind) {
      case "select":
        schema = z.enum(item.options.length > 0 ? (item.options as [string, ...string[]]) : ["-"]);
        break;
      case "number": {
        let number = z.coerce.number().int();
        if (item.min !== null) number = number.min(item.min, `${item.label}: at least ${item.min}`);
        if (item.max !== null) number = number.max(item.max, `${item.label}: at most ${item.max}`);
        schema = number;
        break;
      }
      case "date": {
        const latest = new Date(`${today}T00:00:00Z`);
        latest.setUTCDate(latest.getUTCDate() + (item.max ?? 3650));
        schema = z.iso
          .date(`${item.label}: use a date`)
          .refine((value) => value >= today, `${item.label} can't be in the past`)
          .refine((value) => value <= latest.toISOString().slice(0, 10), `${item.label} is too far ahead`);
        break;
      }
      case "time":
        schema = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${item.label}: use HH:MM`);
        break;
      case "flight":
        // SVC-01: 2–3 character airline code then 1–4 digits, e.g. EK001.
        schema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,3}\d{1,4}$/, "Use a flight number like EK001").refine((value) => /[A-Z]/.test(value.slice(0, 3)), "Use a flight number like EK001");
        break;
      default:
        schema = z.string().trim().min(item.required ? 1 : 0, `${item.label} is required`).max(item.maxLength ?? 500);
    }
    shape[item.name] = item.required ? schema : z.union([z.literal("").transform(() => null), schema]).optional().nullable();
  }
  return z.object(shape);
}

const fieldInput = z.object({
  name: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9]{0,30}$/),
  label: z.string().trim().min(1).max(80),
  kind: z.enum(FIELD_KINDS),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(60)).max(30),
  min: z.number().nullable(),
  max: z.number().nullable(),
  maxLength: z.number().int().min(1).max(5000).nullable(),
});

export const serviceTypeInput = z
  .object({
    key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300),
    chargeable: z.boolean(),
    visa: z.boolean(),
    active: z.boolean(),
    fields: z.array(fieldInput).min(1).max(20),
  })
  .superRefine((value, ctx) => {
    const names = value.fields.map((item) => item.name);
    if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", path: ["fields"], message: "Field names must be unique" });
    value.fields.forEach((item, index) => {
      if (item.kind === "select" && item.options.length === 0) ctx.addIssue({ code: "custom", path: ["fields", index, "options"], message: "A choice field needs options" });
    });
  });
