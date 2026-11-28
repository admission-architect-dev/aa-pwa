import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

export const CLIENT_FORM_STATUSES = ["awaiting_guardian", "awaiting_staff", "completed"] as const;
export type ClientFormStatus = (typeof CLIENT_FORM_STATUSES)[number];
export type SignerRole = "student" | "guardian" | "staff";

export type FormSignature = {
  role: SignerRole;
  userId: string;
  name: string;
  /** Staff only: their job title. */
  title: string | null;
  method: "drawn" | "typed";
  strokes: [number, number][][];
  signedAt: Date;
  ip: string | null;
  userAgent: string | null;
  /** The SHA-256 of the exact form content this person signed. */
  contentHash: string;
};

/**
 * R100: one signed client form. Written once when the student signs; later
 * steps only add a signature and move the status forward (never edit values).
 * A wording change is a new template version, signed as a new record.
 */
export type ClientFormRecord = {
  _id: string;
  studentId: string;
  templateKey: string;
  templateVersion: number;
  /** The student was under 18 when they signed, so a parent or guardian signs too. */
  minor: boolean;
  values: Record<string, string>;
  choice: { key: string; detail: string } | null;
  consents: Record<string, boolean>;
  contentHash: string;
  status: ClientFormStatus;
  signatures: FormSignature[];
  pdfFileId: string | null;
  pdfSha256: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const signatureSchema = new Schema<FormSignature>(
  {
    role: { type: String, required: true, enum: ["student", "guardian", "staff"] },
    userId: { type: String, required: true },
    name: { type: String, required: true },
    title: { type: String, default: null },
    method: { type: String, required: true, enum: ["drawn", "typed"] },
    strokes: { type: [[[Number]]], default: [] },
    signedAt: { type: Date, required: true },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    contentHash: { type: String, required: true },
  },
  { _id: false },
);

const clientFormSchema = new Schema<ClientFormRecord>(
  {
    _id: ID_FIELD,
    studentId: { type: String, required: true },
    templateKey: { type: String, required: true },
    templateVersion: { type: Number, required: true },
    minor: { type: Boolean, required: true },
    values: { type: Schema.Types.Mixed, required: true },
    choice: { type: Schema.Types.Mixed, default: null },
    consents: { type: Schema.Types.Mixed, required: true },
    contentHash: { type: String, required: true },
    status: { type: String, required: true, enum: CLIENT_FORM_STATUSES },
    signatures: { type: [signatureSchema], default: [] },
    pdfFileId: { type: String, default: null },
    pdfSha256: { type: String, default: null },
    completedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "clientForms", versionKey: false, strict: true, minimize: false },
);
// One signed copy per student, form and wording version.
clientFormSchema.index({ studentId: 1, templateKey: 1, templateVersion: 1 }, { unique: true });
clientFormSchema.index({ status: 1, updatedAt: -1 });

export const ClientFormModel = defineModel<ClientFormRecord>("ClientForm", clientFormSchema);
