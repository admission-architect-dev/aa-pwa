import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/record-audit";
import { op } from "@/lib/db/connect";

import { INTEGRATED_MASTERS_FEATURE, INTEGRATED_MASTERS_NAMED, INTEGRATED_MASTERS_QUALIFICATION, type Level, POSTGRADUATE_MASTERS_MAX_MONTHS, SCOTTISH_UNDERGRADUATE_MA } from "../constants/university.constants";
import { CourseModel } from "./university.model";

const relabelInput = z.object({ apply: z.enum(["yes"]).optional() });

/**
 * QA 17 Dec: courses imported before the "Integrated Master's" level existed (MEng, MSci, MPharm…
 * filed as Bachelor's or Master's). Counts them by default; changes them only with ?apply=yes.
 * Same rule as the import (isIntegratedMasters). Safe to repeat: a second run finds nothing.
 */
export const catalogueRelabelJobDefinition = {
  name: "jobs.catalogue-relabel",
  access: { kind: "job" },
  input: relabelInput,
  handler: async (input) => {
    // 18 Dec: production courses say "Degree", so the features marker is what finds them.
    const filter = {
      level: op({ $in: ["bachelors", "masters"] as Level[] }),
      $or: [{ qualificationType: op({ $regex: INTEGRATED_MASTERS_QUALIFICATION }) }, { features: op({ $regex: INTEGRATED_MASTERS_FEATURE }) }],
      // Irtaza, 18 Dec: Scottish MAs are first degrees and stay Bachelor's.
      name: op({ $not: SCOTTISH_UNDERGRADUATE_MA }),
      // Irtaza, 26 Dec (R155): a Master's of two years or less stays Master's unless it is marked integrated.
      $nor: [
        {
          level: "masters" as Level,
          durationMonths: op({ $lte: POSTGRADUATE_MASTERS_MAX_MONTHS }),
          qualificationType: op({ $not: INTEGRATED_MASTERS_NAMED }),
          features: op({ $not: INTEGRATED_MASTERS_FEATURE }),
        },
      ],
    };
    const [fromBachelors, fromMasters] = await Promise.all([
      CourseModel.countDocuments({ ...filter, level: "bachelors" }),
      CourseModel.countDocuments({ ...filter, level: "masters" }),
    ]);
    if (input.apply !== "yes") return { applied: false, fromBachelors, fromMasters, changed: 0 };
    const { modifiedCount } = await CourseModel.updateMany(filter, { $set: { level: "integrated_masters" } });
    await recordAudit({ actor: { type: "system", job: "catalogue-relabel" }, action: "catalogue.relabel_integrated_masters", targetType: "course", targetId: "integrated_masters", after: { fromBachelors, fromMasters, changed: modifiedCount } });
    return { applied: true, fromBachelors, fromMasters, changed: modifiedCount };
  },
} satisfies GuardDefinition<typeof relabelInput, { applied: boolean; fromBachelors: number; fromMasters: number; changed: number }>;
