import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { GUIDE_AUDIENCE_KEYS, type GuideAudience } from "../help-content";

/** HELP-01: a versioned PDF guide. The newest unarchived one per audience and task is shown. */
export type HelpGuideRecord = {
  _id: string;
  audience: GuideAudience;
  /** null = the full guide for the audience; otherwise a task such as "upload-documents". */
  task: string | null;
  title: string;
  version: string;
  /** The app release the guide matches (HELP-01). */
  appVersion: string;
  fileId: string;
  size: number;
  archived: boolean;
  createdBy: string;
  createdAt: Date;
};

const guideSchema = new Schema<HelpGuideRecord>(
  {
    _id: ID_FIELD,
    audience: { type: String, required: true, enum: GUIDE_AUDIENCE_KEYS },
    task: { type: String, default: null },
    title: { type: String, required: true },
    version: { type: String, required: true },
    appVersion: { type: String, required: true },
    fileId: { type: String, required: true },
    size: { type: Number, required: true },
    archived: { type: Boolean, default: false },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "helpGuides", versionKey: false, strict: true },
);
guideSchema.index({ audience: 1, task: 1, archived: 1, createdAt: -1 });

export const HelpGuideModel = defineModel<HelpGuideRecord>("HelpGuide", guideSchema);

/** HELP-03: tip text changed by a Content Editor (_id = tip key). */
export type HelpTipRecord = { _id: string; text: string; updatedBy: string; updatedAt: Date };

const tipSchema = new Schema<HelpTipRecord>(
  { _id: { type: String, required: true }, text: { type: String, required: true }, updatedBy: { type: String, required: true }, updatedAt: { type: Date, required: true } },
  { collection: "helpTips", versionKey: false, strict: true },
);

export const HelpTipModel = defineModel<HelpTipRecord>("HelpTip", tipSchema);

/** HELP-03: which walkthroughs a person has finished (_id = userId). */
export type WalkthroughRecord = { _id: string; completed: { key: string; at: Date }[] };

const walkthroughSchema = new Schema<WalkthroughRecord>(
  { _id: { type: String, required: true }, completed: { type: [new Schema({ key: String, at: Date }, { _id: false })], default: [] } },
  { collection: "walkthroughs", versionKey: false, strict: true },
);

export const WalkthroughModel = defineModel<WalkthroughRecord>("Walkthrough", walkthroughSchema);
