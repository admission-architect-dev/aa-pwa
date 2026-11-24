import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  APPLICATION_STATUSES,
  DELIVERABLES,
  type Deliverable,
  ENROLMENT_STATUSES,
  type EnrolmentStatus,
  FIELD_KEYS,
  type InternApplicationStatus,
  type InternshipField,
  PARTNER_STATUSES,
  type PartnerStatus,
  PROGRAMME_STATUSES,
  type ProgrammeStatus,
  SUBMISSION_STATUSES,
  type SubmissionStatus,
} from "../constants";

type History<S> = { status: S; at: Date; by: string; reason?: string | null }[];
const historySchema = new Schema({ status: String, at: Date, by: String, reason: { type: String, default: null } }, { _id: false });

// ─── Partner organisations (SRD 4.11 step 1, VINT-01) ──────────────────────

export type PartnerOrgRecord = {
  _id: string;
  legalName: string;
  website: string;
  registrationNumber: string;
  country: string;
  contactName: string;
  contactEmail: string;
  /** Partner users who act for this organisation (supervisors included). */
  memberIds: string[];
  status: PartnerStatus;
  /** VINT-01: why an Admin approved a contact email that doesn't match the website. */
  domainOverrideReason: string | null;
  agreement: { version: string; acceptedAt: Date; acceptedBy: string } | null;
  /** VINT-11: each supervisor accepts the safeguarding code before working with minors. */
  safeguarding: { userId: string; version: string; acceptedAt: Date }[];
  history: History<PartnerStatus>;
  createdAt: Date;
  updatedAt: Date;
};

const partnerSchema = new Schema<PartnerOrgRecord>(
  {
    _id: ID_FIELD,
    legalName: { type: String, required: true },
    website: { type: String, required: true },
    registrationNumber: { type: String, required: true },
    country: { type: String, required: true },
    contactName: { type: String, required: true },
    contactEmail: { type: String, required: true },
    memberIds: { type: [String], default: [] },
    status: { type: String, required: true, enum: PARTNER_STATUSES },
    domainOverrideReason: { type: String, default: null },
    agreement: { type: new Schema({ version: String, acceptedAt: Date, acceptedBy: String }, { _id: false }), default: null },
    safeguarding: { type: [new Schema({ userId: String, version: String, acceptedAt: Date }, { _id: false })], default: [] },
    history: { type: [historySchema], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "partnerOrgs", versionKey: false, strict: true },
);
partnerSchema.index({ memberIds: 1 });
partnerSchema.index({ status: 1, createdAt: -1 });

export const PartnerOrgModel = defineModel<PartnerOrgRecord>("PartnerOrg", partnerSchema);

// ─── Programmes (step 2, VINT-02) ──────────────────────────────────────────

export type ProgrammeTask = { key: string; title: string; description: string; dueDate: string; deliverable: Deliverable; rubric: string; required: boolean };
export type ProgrammeMilestone = { key: string; title: string; week: number; tasks: ProgrammeTask[] };

export type ProgrammeRecord = {
  _id: string;
  orgId: string;
  title: string;
  field: InternshipField;
  description: string;
  outcomes: string[];
  eligibility: { minAge: number | null; levels: string[]; skills: string[] };
  weeklyHours: number;
  durationWeeks: number;
  seats: number;
  /** VINT-03: changed only by an atomic conditional update. */
  seatsTaken: number;
  startDate: string;
  deadline: string;
  fee: { amountMinor: number; currency: "PKR" | "USD" | "GBP" } | null;
  /** VINT-06 thresholds, per programme (defaults from settings). */
  attendancePercent: number;
  milestones: ProgrammeMilestone[];
  screeningQuestions: string[];
  supervisorIds: string[];
  status: ProgrammeStatus;
  history: History<ProgrammeStatus>;
  ratingCount: number;
  ratingTotal: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const taskSchema = new Schema<ProgrammeTask>(
  { key: String, title: String, description: String, dueDate: String, deliverable: { type: String, enum: DELIVERABLES }, rubric: String, required: Boolean },
  { _id: false },
);

const programmeSchema = new Schema<ProgrammeRecord>(
  {
    _id: ID_FIELD,
    orgId: { type: String, required: true },
    title: { type: String, required: true },
    field: { type: String, required: true, enum: FIELD_KEYS },
    description: { type: String, required: true },
    outcomes: { type: [String], default: [] },
    eligibility: { type: new Schema({ minAge: { type: Number, default: null }, levels: [String], skills: [String] }, { _id: false }), required: true },
    weeklyHours: { type: Number, required: true },
    durationWeeks: { type: Number, required: true },
    seats: { type: Number, required: true },
    seatsTaken: { type: Number, default: 0 },
    startDate: { type: String, required: true },
    deadline: { type: String, required: true },
    fee: { type: new Schema({ amountMinor: Number, currency: String }, { _id: false }), default: null },
    attendancePercent: { type: Number, required: true },
    milestones: { type: [new Schema({ key: String, title: String, week: Number, tasks: [taskSchema] }, { _id: false })], default: [] },
    screeningQuestions: { type: [String], default: [] },
    supervisorIds: { type: [String], default: [] },
    status: { type: String, required: true, enum: PROGRAMME_STATUSES },
    history: { type: [historySchema], default: [] },
    ratingCount: { type: Number, default: 0 },
    ratingTotal: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "programmes", versionKey: false, strict: true },
);
programmeSchema.index({ status: 1, startDate: 1 });
programmeSchema.index({ orgId: 1, createdAt: -1 });

export const ProgrammeModel = defineModel<ProgrammeRecord>("Programme", programmeSchema);

// ─── Applications (steps 3–5, VINT-03) ─────────────────────────────────────

export type InternApplicationRecord = {
  _id: string;
  programmeId: string;
  orgId: string;
  studentId: string;
  statement: string;
  cvDocumentId: string | null;
  answers: string[];
  status: InternApplicationStatus;
  offerExpiresAt: Date | null;
  orderId: string | null;
  history: History<InternApplicationStatus>;
  createdAt: Date;
  updatedAt: Date;
};

const internApplicationSchema = new Schema<InternApplicationRecord>(
  {
    _id: ID_FIELD,
    programmeId: { type: String, required: true },
    orgId: { type: String, required: true },
    studentId: { type: String, required: true },
    statement: { type: String, required: true },
    cvDocumentId: { type: String, default: null },
    answers: { type: [String], default: [] },
    status: { type: String, required: true, enum: APPLICATION_STATUSES },
    offerExpiresAt: { type: Date, default: null },
    orderId: { type: String, default: null },
    history: { type: [historySchema], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "internApplications", versionKey: false, strict: true },
);
// VINT-03: one application per student per programme.
internApplicationSchema.index({ programmeId: 1, studentId: 1 }, { unique: true });
internApplicationSchema.index({ orgId: 1, status: 1 });
internApplicationSchema.index({ studentId: 1, createdAt: -1 });
internApplicationSchema.index({ status: 1, offerExpiresAt: 1 });

export const InternApplicationModel = defineModel<InternApplicationRecord>("InternApplication", internApplicationSchema);

// ─── Enrolments and delivery (steps 6–8) ───────────────────────────────────

export type EvaluationRecord = { skills: { skill: string; rating: number }[]; comments: string; by: string; at: Date };

/** _id = the application id. */
export type EnrolmentRecord = {
  _id: string;
  programmeId: string;
  orgId: string;
  studentId: string;
  status: EnrolmentStatus;
  statusReason: string | null;
  evaluation: EvaluationRecord | null;
  atRisk: boolean;
  atRiskAlertedAt: Date | null;
  /** VINT-10: the partner's rating of the intern (admins only). */
  internRating: { stars: number; comment: string; by: string } | null;
  history: History<EnrolmentStatus>;
  createdAt: Date;
  updatedAt: Date;
};

const enrolmentSchema = new Schema<EnrolmentRecord>(
  {
    _id: { type: String, required: true },
    programmeId: { type: String, required: true },
    orgId: { type: String, required: true },
    studentId: { type: String, required: true },
    status: { type: String, required: true, enum: ENROLMENT_STATUSES },
    statusReason: { type: String, default: null },
    evaluation: {
      type: new Schema({ skills: [new Schema({ skill: String, rating: Number }, { _id: false })], comments: String, by: String, at: Date }, { _id: false }),
      default: null,
    },
    atRisk: { type: Boolean, default: false },
    atRiskAlertedAt: { type: Date, default: null },
    internRating: { type: new Schema({ stars: Number, comment: String, by: String }, { _id: false }), default: null },
    history: { type: [historySchema], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "enrolments", versionKey: false, strict: true },
);
enrolmentSchema.index({ programmeId: 1, status: 1 });
enrolmentSchema.index({ studentId: 1 });

export const EnrolmentModel = defineModel<EnrolmentRecord>("Enrolment", enrolmentSchema);

export type SubmissionAttempt = { kind: Deliverable; documentId: string | null; url: string | null; text: string | null; at: Date; late: boolean };

/** One per enrolment and task; resubmissions add attempts (VINT-05). */
export type SubmissionRecord = {
  _id: string;
  enrolmentId: string;
  programmeId: string;
  orgId: string;
  studentId: string;
  taskKey: string;
  status: SubmissionStatus;
  attempts: SubmissionAttempt[];
  late: boolean;
  revisions: number;
  review: { score: number | null; feedback: string; by: string; at: Date } | null;
  createdAt: Date;
  updatedAt: Date;
};

const submissionSchema = new Schema<SubmissionRecord>(
  {
    _id: ID_FIELD,
    enrolmentId: { type: String, required: true },
    programmeId: { type: String, required: true },
    orgId: { type: String, required: true },
    studentId: { type: String, required: true },
    taskKey: { type: String, required: true },
    status: { type: String, required: true, enum: SUBMISSION_STATUSES },
    attempts: {
      type: [new Schema({ kind: { type: String, enum: DELIVERABLES }, documentId: String, url: String, text: String, at: Date, late: Boolean }, { _id: false })],
      default: [],
    },
    late: { type: Boolean, default: false },
    revisions: { type: Number, default: 0 },
    review: { type: new Schema({ score: { type: Number, default: null }, feedback: String, by: String, at: Date }, { _id: false }), default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "internSubmissions", versionKey: false, strict: true },
);
submissionSchema.index({ enrolmentId: 1, taskKey: 1 }, { unique: true });
submissionSchema.index({ orgId: 1, status: 1 });

export const SubmissionModel = defineModel<SubmissionRecord>("InternSubmission", submissionSchema);

/** A live check-in and who attended (step 6). */
export type CheckInRecord = { _id: string; programmeId: string; title: string; at: Date; present: string[]; absent: string[]; recordedBy: string; createdAt: Date };

const checkInSchema = new Schema<CheckInRecord>(
  {
    _id: ID_FIELD,
    programmeId: { type: String, required: true },
    title: { type: String, required: true },
    at: { type: Date, required: true },
    present: { type: [String], default: [] },
    absent: { type: [String], default: [] },
    recordedBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "internCheckIns", versionKey: false, strict: true },
);
checkInSchema.index({ programmeId: 1, at: 1 });

export const CheckInModel = defineModel<CheckInRecord>("InternCheckIn", checkInSchema);

// ─── Certificates (VINT-07/08) ─────────────────────────────────────────────

export type CertificateRecord = {
  _id: string;
  /** sha256 of the public code; the code itself is only kept sealed. */
  codeHash: string;
  codeSealed: string;
  enrolmentId: string;
  studentId: string;
  studentName: string;
  programmeTitle: string;
  partnerName: string;
  startDate: string;
  endDate: string;
  hours: number;
  status: "valid" | "revoked";
  revokedReason: string | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  pdfFileId: string;
  issuedBy: string;
  /** VINT-08: issued without eligibility on a Super Admin's override. */
  override: { by: string; reason: string } | null;
  createdAt: Date;
};

const certificateSchema = new Schema<CertificateRecord>(
  {
    _id: ID_FIELD,
    codeHash: { type: String, required: true },
    codeSealed: { type: String, required: true },
    enrolmentId: { type: String, required: true },
    studentId: { type: String, required: true },
    studentName: { type: String, required: true },
    programmeTitle: { type: String, required: true },
    partnerName: { type: String, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    hours: { type: Number, required: true },
    status: { type: String, required: true, enum: ["valid", "revoked"] },
    revokedReason: { type: String, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: String, default: null },
    pdfFileId: { type: String, required: true },
    issuedBy: { type: String, required: true },
    override: { type: new Schema({ by: String, reason: String }, { _id: false }), default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "certificates", versionKey: false, strict: true },
);
certificateSchema.index({ codeHash: 1 }, { unique: true });
certificateSchema.index({ enrolmentId: 1 }, { unique: true });
certificateSchema.index({ studentId: 1 });

export const CertificateModel = defineModel<CertificateRecord>("Certificate", certificateSchema);

// ─── Messages, reports and ratings (VINT-10/11/12) ─────────────────────────

/** threadKey: "announce" for programme announcements, or the enrolment id for a per-intern thread. */
export type InternMessageRecord = {
  _id: string;
  programmeId: string;
  orgId: string;
  threadKey: string;
  authorId: string;
  authorRole: "student" | "partner" | "staff";
  text: string;
  documentId: string | null;
  /** VINT-11: the intern was under 18 when this was sent. */
  involvesMinor: boolean;
  reported: boolean;
  deleteAfter: Date;
  createdAt: Date;
};

const messageSchema = new Schema<InternMessageRecord>(
  {
    _id: ID_FIELD,
    programmeId: { type: String, required: true },
    orgId: { type: String, required: true },
    threadKey: { type: String, required: true },
    authorId: { type: String, required: true },
    authorRole: { type: String, required: true, enum: ["student", "partner", "staff"] },
    text: { type: String, required: true },
    documentId: { type: String, default: null },
    involvesMinor: { type: Boolean, default: false },
    reported: { type: Boolean, default: false },
    deleteAfter: { type: Date, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "internMessages", versionKey: false, strict: true },
);
messageSchema.index({ programmeId: 1, threadKey: 1, createdAt: 1 });
messageSchema.index({ involvesMinor: 1, createdAt: -1 });
messageSchema.index({ deleteAfter: 1 });

export const InternMessageModel = defineModel<InternMessageRecord>("InternMessage", messageSchema);

/** VINT-12: an abuse report opens a ticket with a copy of the message. */
export type MessageReportRecord = {
  _id: string;
  messageId: string;
  programmeId: string;
  reporterId: string;
  reason: string;
  messageCopy: { authorId: string; text: string; createdAt: Date };
  status: "open" | "closed";
  resolution: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const reportSchema = new Schema<MessageReportRecord>(
  {
    _id: ID_FIELD,
    messageId: { type: String, required: true },
    programmeId: { type: String, required: true },
    reporterId: { type: String, required: true },
    reason: { type: String, required: true },
    messageCopy: { type: new Schema({ authorId: String, text: String, createdAt: Date }, { _id: false }), required: true },
    status: { type: String, required: true, enum: ["open", "closed"] },
    resolution: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "internMessageReports", versionKey: false, strict: true },
);
reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ messageId: 1, reporterId: 1 }, { unique: true });

export const MessageReportModel = defineModel<MessageReportRecord>("InternMessageReport", reportSchema);

/** VINT-10: the student's rating of the programme and supervisor (_id = enrolment id). */
export type ProgrammeRatingRecord = { _id: string; programmeId: string; studentId: string; programmeStars: number; supervisorStars: number; comment: string; createdAt: Date };

const ratingSchema = new Schema<ProgrammeRatingRecord>(
  {
    _id: { type: String, required: true },
    programmeId: { type: String, required: true },
    studentId: { type: String, required: true },
    programmeStars: { type: Number, required: true },
    supervisorStars: { type: Number, required: true },
    comment: { type: String, default: "" },
    createdAt: { type: Date, required: true },
  },
  { collection: "programmeRatings", versionKey: false, strict: true },
);
ratingSchema.index({ programmeId: 1 });

export const ProgrammeRatingModel = defineModel<ProgrammeRatingRecord>("ProgrammeRating", ratingSchema);
