import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { prepareDatabase } from "@/lib/access/prepare-database";
import { getServerDeps } from "@/lib/server-deps";

import type { CostOptionsView } from "../types/cost.types";
import { findActiveTable, toCostOptionsView } from "./cost-service";

/** Refreshed immediately when a table is published. */
export const COST_RATES_CACHE_TAG = "cost-rates";

/**
 * The live rates, shared by every visitor. Cached for minutes, not hours, so a
 * future-dated version goes live soon after its date. Null until one is published.
 */
export async function getCachedCostOptions(country: string): Promise<CostOptionsView | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(COST_RATES_CACHE_TAG);
  const deps = getServerDeps();
  await prepareDatabase(deps);
  const table = await findActiveTable(country, deps.clock);
  return table ? toCostOptionsView(table) : null;
}
