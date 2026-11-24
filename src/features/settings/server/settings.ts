import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { AppError } from "@/lib/errors/app-error";

import {
  defaultSettings,
  isSettingKey,
  SETTING_KEYS,
  SETTINGS,
  type SettingKey,
  type SettingValue,
  type SettingValues,
} from "../settings.registry";
import { SettingModel } from "./setting.model";

/** Settings change rarely; each server instance re-reads them at most this often. */
const CACHE_MS = 30_000;
let cache: { values: SettingValues; loadedAt: number } | null = null;

/** Drops the cached values (after a change, and between tests). */
export function clearSettingsCache(): void {
  cache = null;
}

/**
 * Every setting, with stored values validated against the registry. A stored
 * value that no longer passes (e.g. after a range change) falls back to the
 * default and is logged, so a bad record can never break a feature.
 */
export async function getSettings(): Promise<SettingValues> {
  // Wall-clock for the cache only; business timers use the injected clock.
  if (cache && Date.now() - cache.loadedAt < CACHE_MS) return cache.values;
  const values = defaultSettings();
  const stored = await SettingModel.find({}).lean();
  for (const record of stored) {
    if (!isSettingKey(record._id)) continue;
    const parsed = SETTINGS[record._id].schema.safeParse(record.value);
    if (parsed.success) Object.assign(values, { [record._id]: parsed.data });
    else console.error(JSON.stringify({ level: "error", event: "settings.invalid_stored_value", key: record._id }));
  }
  cache = { values, loadedAt: Date.now() };
  return values;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  return (await getSettings())[key];
}

export type SettingAdminView = {
  key: SettingKey;
  value: unknown;
  isDefault: boolean;
  updatedAt: string | null;
};

export async function listSettingsForAdmin(): Promise<SettingAdminView[]> {
  const values = await getSettings();
  const stored = new Map((await SettingModel.find({}, { updatedAt: 1 }).lean()).map((record) => [record._id, record.updatedAt]));
  return SETTING_KEYS.map((key) => ({
    key,
    value: values[key],
    isDefault: !stored.has(key),
    updatedAt: stored.get(key)?.toISOString() ?? null,
  }));
}

const updateSettingSchema = z.object({
  key: z.string().trim().refine(isSettingKey, "Unknown setting"),
  value: z.unknown(),
});

/** Super Admin changes one business rule (SRD 7). Audited with before and after. */
export const updateSettingDefinition = {
  name: "settings.update",
  access: { kind: "permission", permission: "settings:manage" },
  input: updateSettingSchema,
  handler: async (input, ctx) => {
    if (!isSettingKey(input.key)) throw new AppError("NOT_FOUND", "Unknown setting.");
    const definition = SETTINGS[input.key];
    const parsed = definition.schema.safeParse(input.value);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "This value isn't allowed.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "value", code: "invalid_value", message }]);
    }
    const before = await getSetting(input.key);
    const now = ctx.deps.clock.now();
    await SettingModel.updateOne(
      { _id: input.key },
      { $set: { value: parsed.data, updatedBy: ctx.user?.id ?? "unknown", updatedAt: now } },
      { upsert: true },
    );
    clearSettingsCache();
    await recordAudit({
      actor: actorOf(ctx.user),
      action: "settings.updated",
      targetType: "setting",
      targetId: input.key,
      meta: ctx.meta,
      before: { value: before },
      after: { value: parsed.data },
    });
    return { key: input.key, value: parsed.data as unknown };
  },
} satisfies GuardDefinition<typeof updateSettingSchema, { key: SettingKey; value: unknown }>;

const resetSettingSchema = z.object({ key: z.string().trim().refine(isSettingKey, "Unknown setting") });

/** Puts one setting back to the SRD default. */
export const resetSettingDefinition = {
  name: "settings.reset",
  access: { kind: "permission", permission: "settings:manage" },
  input: resetSettingSchema,
  handler: async (input, ctx) => {
    if (!isSettingKey(input.key)) throw new AppError("NOT_FOUND", "Unknown setting.");
    const before = await getSetting(input.key);
    await SettingModel.deleteOne({ _id: input.key });
    clearSettingsCache();
    await recordAudit({
      actor: actorOf(ctx.user),
      action: "settings.reset",
      targetType: "setting",
      targetId: input.key,
      meta: ctx.meta,
      before: { value: before },
      after: { value: SETTINGS[input.key].default },
    });
    return { key: input.key };
  },
} satisfies GuardDefinition<typeof resetSettingSchema, { key: SettingKey }>;
