import { Schema } from "mongoose";

import { BASE_SCHEMA_OPTIONS, ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import type { CostKeyLabel, CostQuestion } from "../types/cost.types";

export const COST_TABLE_STATUSES = ["draft", "published"] as const;
export type CostTableStatus = (typeof COST_TABLE_STATUSES)[number];

/**
 * One version of the living-cost rates for a country (COST-01). A published
 * version never changes: a new rate is a new version, and the newest one whose
 * effective date has arrived is the live one.
 */
export type CostRateTable = {
  _id: string;
  country: string;
  currency: string;
  /** Null while a draft. */
  version: number | null;
  status: CostTableStatus;
  /** From the app clock. Null on a draft that has no date yet. */
  effectiveFrom: Date | null;
  sourceNote: string;
  cityTiers: CostKeyLabel[];
  categories: CostKeyLabel[];
  questions: CostQuestion[];
  publishedBy: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const keyLabelSchema = new Schema<CostKeyLabel>(
  { key: { type: String, required: true }, label: { type: String, required: true } },
  { _id: false },
);

const costRateTableSchema = new Schema<CostRateTable>(
  {
    _id: ID_FIELD,
    country: { type: String, required: true },
    currency: { type: String, required: true },
    version: { type: Number, default: null },
    status: { type: String, required: true, enum: COST_TABLE_STATUSES, default: "draft" },
    effectiveFrom: { type: Date, default: null },
    sourceNote: { type: String, default: "" },
    cityTiers: { type: [keyLabelSchema], default: [] },
    categories: { type: [keyLabelSchema], default: [] },
    // Checked against UK_COST_STRUCTURE before saving; a nested record of amounts.
    questions: { type: Schema.Types.Mixed, default: [] },
    publishedBy: { type: String, default: null },
    publishedAt: { type: Date, default: null },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "costRateTables", minimize: false },
);
costRateTableSchema.index({ country: 1, version: 1 }, { unique: true, partialFilterExpression: { version: { $type: "number" } } });
costRateTableSchema.index({ country: 1 }, { unique: true, name: "one_draft_per_country", partialFilterExpression: { status: "draft" } });
costRateTableSchema.index({ country: 1, status: 1, version: -1, effectiveFrom: 1 });

const LOCKED = "This published rate version is locked";

// Every model-level write only ever matches drafts, so published versions can't be touched.
for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  costRateTableSchema.pre(operation, function onlyDrafts() {
    this.where({ status: "draft" });
  });
}
for (const operation of ["updateOne", "deleteOne"] as const) {
  costRateTableSchema.pre(operation, { document: true, query: false }, function blockPublished() {
    if (this.status === "published") throw new Error(LOCKED);
  });
}
costRateTableSchema.pre("bulkWrite", function blockBulkWrite() {
  throw new Error(`${LOCKED}: bulk writes are not allowed`);
});
costRateTableSchema.pre("save", function blockResave() {
  if (this.isNew) return;
  if (this.$locals.loadedAsPublished === true || this.status === "published") throw new Error(LOCKED);
  // A partial load, or a draft published since it was read: the write only matches a draft.
  this.$where = { ...this.$where, status: "draft" };
});
costRateTableSchema.post("init", function rememberStatus() {
  this.$locals.loadedAsPublished = this.status === "published";
});

export const CostRateTableModel = defineModel<CostRateTable>("CostRateTable", costRateTableSchema);
