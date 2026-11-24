import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/** One changed business setting (SRD 9 config_settings). Unchanged keys use the registry default. */
export type SettingRecord = {
  /** The setting key, e.g. "booking.freeCancelHours". */
  _id: string;
  value: unknown;
  updatedBy: string;
  updatedAt: Date;
};

const settingSchema = new Schema<SettingRecord>(
  {
    _id: { type: String, required: true },
    value: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "configSettings", versionKey: false, strict: true },
);

export const SettingModel = defineModel<SettingRecord>("Setting", settingSchema);
