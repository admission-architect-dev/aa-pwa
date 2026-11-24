import { Schema } from "mongoose";

import { CURRENCIES, type Currency } from "@/features/payments/constants/payment.constants";
import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import type { ServiceType } from "../service-types";

/** SVC-04: Admin-added or changed service types (_id = key). */
export type ServiceTypeRecord = ServiceType & { _id: string; updatedBy: string; updatedAt: Date };

const serviceTypeSchema = new Schema<ServiceTypeRecord>(
  {
    _id: { type: String, required: true },
    key: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    chargeable: { type: Boolean, required: true },
    visa: { type: Boolean, required: true },
    active: { type: Boolean, required: true },
    fields: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "serviceTypes", versionKey: false, strict: true },
);

export const ServiceTypeModel = defineModel<ServiceTypeRecord>("ServiceType", serviceTypeSchema);

export const SERVICE_STATUSES = ["submitted", "quoted", "accepted", "paid", "in_progress", "completed", "cancelled"] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export type ServiceQuote = { amountMinor: number; currency: Currency; validUntil: Date; note: string; quotedBy: string; quotedAt: Date };

export type ServiceRequestRecord = {
  _id: string;
  studentId: string;
  typeKey: string;
  typeTitle: string;
  chargeable: boolean;
  visa: boolean;
  data: Record<string, unknown>;
  status: ServiceStatus;
  /** Fixed once accepted (SRD 4.14 step 3). */
  quote: ServiceQuote | null;
  orderId: string | null;
  messages: { authorId: string; staff: boolean; text: string; at: Date }[];
  history: { status: ServiceStatus; at: Date; by: string }[];
  createdAt: Date;
  updatedAt: Date;
};

const serviceRequestSchema = new Schema<ServiceRequestRecord>(
  {
    _id: ID_FIELD,
    studentId: { type: String, required: true },
    typeKey: { type: String, required: true },
    typeTitle: { type: String, required: true },
    chargeable: { type: Boolean, required: true },
    visa: { type: Boolean, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    status: { type: String, required: true, enum: SERVICE_STATUSES },
    quote: {
      type: new Schema<ServiceQuote>(
        { amountMinor: Number, currency: { type: String, enum: CURRENCIES }, validUntil: Date, note: String, quotedBy: String, quotedAt: Date },
        { _id: false },
      ),
      default: null,
    },
    orderId: { type: String, default: null },
    messages: { type: [new Schema({ authorId: String, staff: Boolean, text: String, at: Date }, { _id: false })], default: [] },
    history: { type: [new Schema({ status: String, at: Date, by: String }, { _id: false })], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "serviceRequests", versionKey: false, strict: true },
);
serviceRequestSchema.index({ studentId: 1, _id: -1 });
serviceRequestSchema.index({ status: 1, _id: -1 });

export const ServiceRequestModel = defineModel<ServiceRequestRecord>("ServiceRequest", serviceRequestSchema);
