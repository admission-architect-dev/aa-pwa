import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { RIASEC, type BankItem, type RiasecScores } from "../riasec";

/** PSY-01: item banks are versioned; one is active. _id = version. */
export type PsyBankRecord = { _id: string; items: BankItem[]; active: boolean; note: string; createdBy: string; createdAt: Date };

const bankSchema = new Schema<PsyBankRecord>(
  {
    _id: { type: String, required: true },
    items: { type: [new Schema({ id: String, type: { type: String, enum: RIASEC }, text: String }, { _id: false })], required: true },
    active: { type: Boolean, required: true },
    note: { type: String, default: "" },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "psyBanks", versionKey: false, strict: true },
);
bankSchema.index({ active: 1 });

export const PsyBankModel = defineModel<PsyBankRecord>("PsyBank", bankSchema);

const scoresSchema = new Schema(Object.fromEntries(RIASEC.map((type) => [type, Number])), { _id: false });

/** One completed test. The full report is shown with the entitlement or a counsellor's unlock (PSY-03). */
export type PsyResultRecord = {
  _id: string;
  userId: string;
  bankVersion: string;
  answers: Record<string, number>;
  scores: RiasecScores;
  percent: RiasecScores;
  code: string;
  unlockedBy: string | null;
  explanation: string | null;
  createdAt: Date;
};

const resultSchema = new Schema<PsyResultRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    bankVersion: { type: String, required: true },
    answers: { type: Schema.Types.Mixed, required: true },
    scores: { type: scoresSchema, required: true },
    percent: { type: scoresSchema, required: true },
    code: { type: String, required: true },
    unlockedBy: { type: String, default: null },
    explanation: { type: String, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "psyResults", versionKey: false, strict: true },
);
resultSchema.index({ userId: 1, createdAt: -1 });

export const PsyResultModel = defineModel<PsyResultRecord>("PsyResult", resultSchema);
