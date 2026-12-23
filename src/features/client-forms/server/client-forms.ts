import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { ProfileModel } from "@/features/profiles/server/profile.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import { op } from "@/lib/db/connect";
import type { SessionUser } from "@/lib/auth/session";
import { ADULT_AGE, UserModel } from "@/lib/auth/user.model";
import { AppError, type ErrorDetail } from "@/lib/errors/app-error";
import { putFile, readFile } from "@/lib/storage/file-store";
import { HOUR_MS } from "@/lib/time/clock";
import { ageOn } from "@/lib/time/age";

import { isReadyToSign, NOT_READY_MESSAGE, PAUSED_MESSAGE } from "../readiness";
import { type SignatureInput, signatureInput } from "../signature";
import { CLIENT_FORM_KEYS, type ClientFormTemplate, fieldsFor, templateFor } from "../templates";
import { type ClientFormRecord, type ClientFormStatus, ClientFormModel, type FormSignature, type SignerRole } from "./client-form.model";
import { buildClientFormPdf } from "./form-pdf";

const STAFF_PERMISSION = "document:manage";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * The exact content someone signs: the template wording plus the answers.
 * Its SHA-256 is stored with the form and with every signature (R100), so a
 * later change to either is detectable.
 */
export function contentHashOf(template: ClientFormTemplate, form: Pick<ClientFormRecord, "values" | "choice" | "consents" | "minor">): string {
  return sha256(
    JSON.stringify({
      template: { key: template.key, version: template.version, intro: template.intro, fields: template.fields, choice: template.choice ?? null, blocks: template.blocks, consents: template.consents },
      minor: form.minor,
      values: form.values,
      choice: form.choice,
      consents: form.consents,
    }),
  );
}

async function isMinorStudent(studentId: string, now: Date): Promise<boolean> {
  const student = await UserModel.findById(studentId, { dateOfBirth: 1 }).lean();
  return Boolean(student?.dateOfBirth && ageOn(student.dateOfBirth, now) < ADULT_AGE);
}

async function isLinkedGuardian(guardianId: string, studentId: string): Promise<boolean> {
  return Boolean(await GuardianLinkModel.exists({ guardianId, studentId, status: "accepted" }));
}

function signatureRecord(role: SignerRole, user: SessionUser, signature: SignatureInput, contentHash: string, ctx: { meta: { ip: string | null; userAgent?: string | null } }, now: Date, title: string | null = null): FormSignature {
  return {
    role,
    userId: user.id,
    name: signature.name,
    title,
    method: signature.method,
    strokes: signature.method === "drawn" ? signature.strokes.map((stroke) => stroke.map(([x, y]) => [x, y] as [number, number])) : [],
    signedAt: now,
    ip: ctx.meta.ip,
    userAgent: ctx.meta.userAgent?.slice(0, 300) ?? null,
    contentHash,
  };
}

function nextStatus(template: ClientFormTemplate, form: Pick<ClientFormRecord, "minor" | "signatures">): ClientFormStatus {
  const signed = new Set(form.signatures.map((s) => s.role));
  if (form.minor && !signed.has("guardian")) return "awaiting_guardian";
  if (template.needsStaffSignature && !signed.has("staff")) return "awaiting_staff";
  return "completed";
}

/** R149: started, but its own version's wording still has blanks, so no one can add a signature. */
function isPaused(form: Pick<ClientFormRecord, "templateKey" | "templateVersion" | "status">): boolean {
  const template = templateFor(form.templateKey, form.templateVersion);
  return form.status !== "completed" && template !== null && !isReadyToSign(template);
}

/** Stores the signed PDF once, with its SHA-256, and marks the form complete. */
async function finalise(form: ClientFormRecord, template: ClientFormTemplate, now: Date): Promise<ClientFormRecord> {
  const student = await UserModel.findById(form.studentId, { name: 1 }).lean();
  const pdf = buildClientFormPdf(template, form, student?.name ?? "");
  const pdfFileId = await putFile(pdf, { kind: "client-form", ownerId: form.studentId, contentType: "application/pdf" }, `${template.key}-v${template.version}.pdf`);
  const updated = await ClientFormModel.findOneAndUpdate(
    { _id: form._id, status: form.status, pdfFileId: null },
    { $set: { status: "completed", pdfFileId, pdfSha256: sha256(pdf), completedAt: now, updatedAt: now } },
    { new: true },
  ).lean<ClientFormRecord>();
  if (!updated) throw new AppError("INVALID_STATE", "This form changed while you were signing. Reload and try again.");
  return updated;
}

// ─── Student fills in and signs ────────────────────────────────────────────

const answersInput = z.object({
  templateKey: z.enum(CLIENT_FORM_KEYS),
  /** The version on the signer's screen. Optional only so a page opened before this check gets the "refresh" message. */
  templateVersion: z.number().int().positive().optional(),
  values: z.record(z.string().max(40), z.string().max(1000)),
  choice: z.object({ key: z.string().max(40), detail: z.string().max(400).default("") }).nullable().default(null),
  consents: z.record(z.string().max(40), z.boolean()),
  signature: signatureInput,
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Checks answers against the template; returns clean values or throws VALIDATION_FAILED with per-field details. */
export function checkAnswers(template: ClientFormTemplate, minor: boolean, input: Pick<z.output<typeof answersInput>, "values" | "choice" | "consents">) {
  const details: ErrorDetail[] = [];
  const fields = fieldsFor(template, minor);
  const known = new Set(fields.map((f) => f.key));
  for (const key of Object.keys(input.values)) if (!known.has(key)) details.push({ field: `values.${key}`, code: "unknown_field", message: "This field isn't on the form." });
  const values: Record<string, string> = {};
  for (const field of fields) {
    const value = (input.values[field.key] ?? "").trim().replace(/\s+/g, " ");
    const path = `values.${field.key}`;
    if (!value) {
      if (field.required) details.push({ field: path, code: "required", message: `Enter ${field.label.toLowerCase()}.` });
    } else if (value.length > field.max) details.push({ field: path, code: "too_long", message: `Use ${field.max} characters or fewer.` });
    else if (field.input === "email" && !EMAIL.test(value)) details.push({ field: path, code: "invalid_email", message: "Enter an email address like name@example.com." });
    else if (field.input === "date" && !DATE.test(value)) details.push({ field: path, code: "invalid_date", message: "Enter the date as YYYY-MM-DD." });
    values[field.key] = value;
  }

  let choice: ClientFormRecord["choice"] = null;
  if (template.choice) {
    const option = template.choice.options.find((o) => o.key === input.choice?.key);
    const detail = (input.choice?.detail ?? "").trim().replace(/\s+/g, " ");
    if (!option) details.push({ field: "choice.key", code: "required", message: "Choose a programme." });
    else if (option.detailLabel && !detail) details.push({ field: "choice.detail", code: "required", message: `Enter the ${option.detailLabel.toLowerCase()}.` });
    else if (detail.length > 200) details.push({ field: "choice.detail", code: "too_long", message: "Use 200 characters or fewer." });
    if (option) choice = { key: option.key, detail: option.detailLabel ? detail : "" };
  } else if (input.choice) details.push({ field: "choice", code: "unknown_field", message: "This form has no programme choice." });

  const consentKeys = new Set(template.consents.map((c) => c.key));
  for (const key of Object.keys(input.consents)) if (!consentKeys.has(key)) details.push({ field: `consents.${key}`, code: "unknown_field", message: "This box isn't on the form." });
  const consents: Record<string, boolean> = {};
  for (const consent of template.consents) {
    const ticked = input.consents[consent.key] === true;
    if (consent.required && !ticked) details.push({ field: `consents.${consent.key}`, code: "required", message: "This box must be ticked to sign." });
    consents[consent.key] = ticked;
  }

  if (details.length) throw new AppError("VALIDATION_FAILED", "Check the highlighted answers.", details);
  return { values, choice, consents };
}

export const signAsStudentDefinition = {
  name: "client-forms.sign-student",
  access: { kind: "authenticated" },
  input: answersInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (user.role !== "student") throw new AppError("FORBIDDEN", "Only the student signs this form.");
    const template = templateFor(input.templateKey);
    if (!template) throw new AppError("NOT_FOUND", "Form not found.");
    // Signed once, on whichever version was current then. The unique index only covers the same version.
    if (await ClientFormModel.exists({ studentId: user.id, templateKey: template.key })) throw new AppError("INVALID_STATE", "You've already signed this form.");
    // R149: nobody signs wording that still has blanks.
    if (!isReadyToSign(template)) throw new AppError("INVALID_STATE", NOT_READY_MESSAGE);
    // Nobody signs wording they haven't seen: the page may have been open since before a new version.
    if (input.templateVersion !== template.version) throw new AppError("INVALID_STATE", "This form has been updated, so your signature wasn't saved. Refresh the page and read the new version before you sign.");
    const now = ctx.deps.clock.now();
    const minor = await isMinorStudent(user.id, now);
    const answers = checkAnswers(template, minor, input);
    const draft = { ...answers, minor };
    const contentHash = contentHashOf(template, draft);
    const signatures = [signatureRecord("student", user, input.signature, contentHash, ctx, now)];
    let form: ClientFormRecord;
    try {
      const [created] = await ClientFormModel.create([
        { studentId: user.id, templateKey: template.key, templateVersion: template.version, ...draft, contentHash, status: nextStatus(template, { minor, signatures }), signatures, createdAt: now, updatedAt: now },
      ]);
      if (!created) throw new Error("Client form not created");
      form = created.toObject();
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "You've already signed this form.");
      throw error;
    }
    if (form.status === "completed") form = await finalise({ ...form, status: "completed" }, template, now);
    await recordAudit({ actor: actorOf(user), action: "client_forms.signed_by_student", targetType: "client_form", targetId: form._id, meta: ctx.meta, after: { templateKey: template.key, version: template.version, contentHash, status: form.status } });
    return { formId: form._id, status: form.status };
  },
} satisfies GuardDefinition<typeof answersInput, { formId: string; status: ClientFormStatus }>;

// ─── Parent or guardian signs (student under 18) ───────────────────────────

const countersignInput = z.object({ formId: z.uuid(), signature: signatureInput });

async function addSignature(form: ClientFormRecord, signature: FormSignature, now: Date): Promise<ClientFormRecord> {
  const template = templateFor(form.templateKey, form.templateVersion);
  if (!template) throw new AppError("NOT_FOUND", "Form not found.");
  if (isPaused(form)) throw new AppError("INVALID_STATE", PAUSED_MESSAGE);
  if (contentHashOf(template, form) !== form.contentHash) throw new AppError("INVALID_STATE", "This form's content doesn't match what was signed. Contact Admission Architect.");
  const signatures = [...form.signatures, signature];
  const status = nextStatus(template, { minor: form.minor, signatures });
  // Only moves forward from the status we read, so two signers can't race.
  const updated = await ClientFormModel.findOneAndUpdate(
    { _id: form._id, status: form.status },
    { $push: { signatures: signature }, $set: { status: status === "completed" ? form.status : status, updatedAt: now } },
    { new: true },
  ).lean<ClientFormRecord>();
  if (!updated) throw new AppError("INVALID_STATE", "Someone else signed this form at the same time. Reload the page.");
  return status === "completed" ? finalise(updated, template, now) : updated;
}

export const signAsGuardianDefinition = {
  name: "client-forms.sign-guardian",
  access: { kind: "authenticated" },
  input: countersignInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const form = await ClientFormModel.findById(input.formId).lean<ClientFormRecord>();
    if (!form || user.role !== "parent" || !(await isLinkedGuardian(user.id, form.studentId))) throw new AppError("NOT_FOUND", "Form not found.");
    if (form.status !== "awaiting_guardian") throw new AppError("INVALID_STATE", "This form doesn't need your signature.");
    const now = ctx.deps.clock.now();
    const updated = await addSignature(form, signatureRecord("guardian", user, input.signature, form.contentHash, ctx, now), now);
    await recordAudit({ actor: actorOf(user), action: "client_forms.signed_by_guardian", targetType: "client_form", targetId: form._id, meta: ctx.meta, after: { status: updated.status } });
    return { formId: form._id, status: updated.status };
  },
} satisfies GuardDefinition<typeof countersignInput, { formId: string; status: ClientFormStatus }>;

// ─── Admission Architect countersigns the agreement ────────────────────────

const staffSignInput = z.object({
  formId: z.uuid(),
  title: z
    .string()
    .transform((value) => value.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(2, "Enter your job title.").max(80, "Use 80 characters or fewer.")),
  signature: signatureInput,
});

export const signAsStaffDefinition = {
  name: "client-forms.sign-staff",
  access: { kind: "permission", permission: STAFF_PERMISSION },
  input: staffSignInput,
  rateLimit: { limit: 100, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const form = await ClientFormModel.findById(input.formId).lean<ClientFormRecord>();
    if (!form) throw new AppError("NOT_FOUND", "Form not found.");
    if (form.status !== "awaiting_staff") throw new AppError("INVALID_STATE", "This form isn't waiting for an Admission Architect signature.");
    if (form.studentId === user.id) throw new AppError("FORBIDDEN", "You can't countersign your own form.");
    const now = ctx.deps.clock.now();
    const updated = await addSignature(form, signatureRecord("staff", user, input.signature, form.contentHash, ctx, now, input.title), now);
    await recordAudit({ actor: actorOf(user), action: "client_forms.signed_by_staff", targetType: "client_form", targetId: form._id, meta: ctx.meta, after: { status: updated.status } });
    return { formId: form._id, status: updated.status };
  },
} satisfies GuardDefinition<typeof staffSignInput, { formId: string; status: ClientFormStatus }>;

// ─── Reading ───────────────────────────────────────────────────────────────

/** The student, their linked parent or guardian, or staff with document access; anyone else gets 404. */
async function canView(user: SessionUser, form: ClientFormRecord): Promise<boolean> {
  if (form.studentId === user.id) return true;
  if (user.permissions.has(STAFF_PERMISSION)) return true;
  return user.role === "parent" && isLinkedGuardian(user.id, form.studentId);
}

const downloadInput = z.object({ formId: z.uuid() });

export const downloadClientFormDefinition = {
  name: "client-forms.download",
  access: { kind: "authenticated" },
  input: downloadInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const form = await ClientFormModel.findById(input.formId).lean<ClientFormRecord>();
    if (!form || !(await canView(user, form)) || !form.pdfFileId) throw new AppError("NOT_FOUND", "Signed form not found.");
    const file = await readFile(form.pdfFileId);
    if (!file || sha256(file.bytes) !== form.pdfSha256) throw new AppError("NOT_FOUND", "Signed form not found.");
    await recordAudit({ actor: actorOf(user), action: "client_forms.downloaded", targetType: "client_form", targetId: form._id, meta: ctx.meta });
    return { bytes: file.bytes, filename: `${form.templateKey}-v${form.templateVersion}.pdf` };
  },
} satisfies GuardDefinition<typeof downloadInput, { bytes: Uint8Array; filename: string }>;

export type SignatureView = { role: SignerRole; name: string; title: string | null; method: "drawn" | "typed"; strokes: [number, number][][]; signedAt: string };

export type ClientFormView = {
  id: string;
  templateKey: string;
  templateVersion: number;
  studentName: string;
  minor: boolean;
  status: ClientFormStatus;
  paused: boolean;
  values: Record<string, string>;
  choice: ClientFormRecord["choice"];
  consents: Record<string, boolean>;
  contentHash: string;
  pdfSha256: string | null;
  signatures: SignatureView[];
};

async function toView(form: ClientFormRecord): Promise<ClientFormView> {
  const student = await UserModel.findById(form.studentId, { name: 1 }).lean();
  return {
    id: form._id,
    templateKey: form.templateKey,
    templateVersion: form.templateVersion,
    studentName: student?.name ?? "",
    minor: form.minor,
    status: form.status,
    paused: isPaused(form),
    values: form.values,
    choice: form.choice,
    consents: form.consents,
    contentHash: form.contentHash,
    pdfSha256: form.pdfSha256,
    signatures: form.signatures.map((s) => ({ role: s.role, name: s.name, title: s.title, method: s.method, strokes: s.strokes, signedAt: s.signedAt.toISOString() })),
  };
}

export async function getClientFormForViewer(user: SessionUser, formId: string): Promise<ClientFormView | null> {
  if (!z.uuid().safeParse(formId).success) return null;
  const form = await ClientFormModel.findById(formId).lean<ClientFormRecord>();
  if (!form || !(await canView(user, form))) return null;
  return toView(form);
}

export type StudentFormSummary = { templateKey: string; title: string; formNumber: string; summary: string; ready: boolean; form: { id: string; status: ClientFormStatus; paused: boolean } | null };

/** Each form for the signed-in student, with their signed copy if any. A copy signed on an earlier version counts: nobody signs again when the wording changes. */
export async function listOwnClientForms(user: SessionUser): Promise<StudentFormSummary[]> {
  const forms = await ClientFormModel.find({ studentId: user.id }, { templateKey: 1, templateVersion: 1, status: 1 }).sort({ templateVersion: -1 }).lean<Pick<ClientFormRecord, "_id" | "templateKey" | "templateVersion" | "status">[]>();
  return CLIENT_FORM_KEYS.map((key) => {
    const template = templateFor(key);
    if (!template) throw new Error(`Missing template ${key}`);
    const form = forms.find((f) => f.templateKey === key);
    return { templateKey: key, title: template.title, formNumber: template.formNumber, summary: template.summary, ready: isReadyToSign(template), form: form ? { id: form._id, status: form.status, paused: isPaused(form) } : null };
  });
}

export type FormListItem = { id: string; title: string; studentName: string; status: ClientFormStatus; paused: boolean; updatedAt: string };

async function toListItems(forms: ClientFormRecord[]): Promise<FormListItem[]> {
  const students = await UserModel.find({ _id: op({ $in: [...new Set(forms.map((f) => f.studentId))] }) }, { name: 1 }).lean();
  const names = new Map(students.map((s) => [String(s._id), s.name]));
  return forms.map((f) => ({ id: f._id, title: templateFor(f.templateKey, f.templateVersion)?.title ?? f.templateKey, studentName: names.get(f.studentId) ?? "", status: f.status, paused: isPaused(f), updatedAt: f.updatedAt.toISOString() }));
}

/** Forms of the parent's linked children. */
export async function listGuardianClientForms(user: SessionUser): Promise<FormListItem[]> {
  if (user.role !== "parent") return [];
  const links = await GuardianLinkModel.find({ guardianId: user.id, status: "accepted" }, { studentId: 1 }).lean();
  if (!links.length) return [];
  const forms = await ClientFormModel.find({ studentId: op({ $in: links.map((l) => l.studentId) }) }).sort({ updatedAt: -1 }).limit(100).lean<ClientFormRecord[]>();
  return toListItems(forms);
}

/** Staff: agreements waiting for a countersignature first, then recent signed forms. */
export async function listClientFormsForStaff(): Promise<{ awaiting: FormListItem[]; recent: FormListItem[] }> {
  const [awaiting, recent] = await Promise.all([
    ClientFormModel.find({ status: "awaiting_staff" }).sort({ updatedAt: 1 }).limit(200).lean<ClientFormRecord[]>(),
    ClientFormModel.find({ status: op({ $ne: "awaiting_staff" as const }) }).sort({ updatedAt: -1 }).limit(50).lean<ClientFormRecord[]>(),
  ]);
  return { awaiting: await toListItems(awaiting), recent: await toListItems(recent) };
}

/** Values to start the form with (the student can change them before signing). */
export async function prefillFor(user: SessionUser, template: ClientFormTemplate, now: Date): Promise<{ values: Record<string, string>; minor: boolean }> {
  const [account, profile] = await Promise.all([UserModel.findById(user.id, { name: 1, email: 1, dateOfBirth: 1 }).lean(), ProfileModel.findById(user.id, { phone: 1 }).lean()]);
  const minor = Boolean(account?.dateOfBirth && ageOn(account.dateOfBirth, now) < ADULT_AGE);
  const values: Record<string, string> = {};
  for (const field of fieldsFor(template, minor)) {
    if (field.prefill === "name") values[field.key] = account?.name ?? "";
    if (field.prefill === "email") values[field.key] = account?.email ?? "";
    if (field.prefill === "phone") values[field.key] = profile?.phone ?? "";
    if (field.key === "dateOfBirth" && account?.dateOfBirth) values[field.key] = account.dateOfBirth;
  }
  return { values, minor };
}
