"use server";

import { defineAction } from "@/lib/access/define-action";

import { resetSettingDefinition, updateSettingDefinition } from "./settings";

/** SRD 7 business settings. Super Admin only (settings:manage). */
export const updateSetting = defineAction(updateSettingDefinition);
export const resetSetting = defineAction(resetSettingDefinition);
