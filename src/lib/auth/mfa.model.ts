import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/**
 * RBAC-04 two-step login factor, one per Admin/Super Admin (`_id` = user id).
 * The TOTP seed is sealed (src/lib/auth/secret-box.ts); recovery codes are
 * single-use SHA-256 hashes, never stored in a form that can be read back.
 */
export type MfaFactorRecord = {
  _id: string;
  secretSealed: string;
  /** null while the person is still setting it up. */
  enabledAt: Date | null;
  /** Last accepted TOTP time step: codes from it or earlier are refused (replay). */
  lastUsedStep: number | null;
  recoveryCodes: { hash: string; usedAt: Date | null }[];
  createdAt: Date;
  updatedAt: Date;
};

const mfaFactorSchema = new Schema<MfaFactorRecord>(
  {
    _id: { type: String, required: true },
    secretSealed: { type: String, required: true },
    enabledAt: { type: Date, default: null },
    lastUsedStep: { type: Number, default: null },
    recoveryCodes: { type: [{ _id: false, hash: { type: String, required: true }, usedAt: { type: Date, default: null } }], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "mfaFactors", versionKey: false, strict: true },
);

export const MfaFactorModel = defineModel<MfaFactorRecord>("MfaFactor", mfaFactorSchema);
