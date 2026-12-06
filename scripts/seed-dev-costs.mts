/**
 * Test data for the dev database ONLY (aa_dev): publishes the starter UK living-cost rates
 * (content/cost-rates/uk-starter.json, the same file staging uses; risk register R96) as the
 * UK calculator's first version, so the cost calculator and its home-page card show locally.
 *
 * Published versions are locked, so it never changes one: if aa_dev already has a published
 * UK version, it says so and stops. New rates after that go through Admin > Cost rates.
 * Refuses any database but aa_dev.
 *
 *   node --env-file=.env.local scripts/seed-dev-costs.mts
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import mongoose from "mongoose";

// Plain Node needs the file extension; the type comes from the same file, so the two can't drift.
const CONSTANTS = "../src/features/cost/constants/cost.constants.ts";
const { MAX_AMOUNT_MINOR, UK_COST_STRUCTURE } = (await import(CONSTANTS)) as typeof import("../src/features/cost/constants/cost.constants");

const DEV_DATABASE = "aa_dev";
const MARK = "seed-dev-costs";
const FILE = "content/cost-rates/uk-starter.json";

/** Whole pounds or pounds and pence ("1050", "12.5") → pence. */
function toMinor(text: string, key: string): number {
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new Error(`${key}: "${text}" isn't an amount in pounds.`);
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (minor > MAX_AMOUNT_MINOR) throw new Error(`${key}: amount is too large.`);
  return minor;
}

function buildQuestions(amounts: Record<string, string>) {
  const used = new Set<string>();
  const questions = UK_COST_STRUCTURE.questions.map((question) => ({
    key: question.key,
    label: question.label,
    category: question.category,
    options: question.options.map((option) => ({
      key: option.key,
      label: option.label,
      amountsMinor: Object.fromEntries(
        UK_COST_STRUCTURE.cityTiers.map((tier) => {
          const key = `${question.key}:${option.key}:${tier.key}`;
          const value = amounts[key];
          if (value === undefined) throw new Error(`${FILE} has no amount for ${key}.`);
          used.add(key);
          return [tier.key, toMinor(value, key)];
        }),
      ),
    })),
  }));
  const extra = Object.keys(amounts).filter((key) => !used.has(key));
  if (extra.length > 0) throw new Error(`${FILE} has amounts the calculator doesn't ask about: ${extra.join(", ")}`);
  return { questions, count: used.size };
}

async function main() {
  const file = JSON.parse(readFileSync(FILE, "utf8")) as { sourceNote?: unknown; amounts?: unknown };
  if (typeof file.sourceNote !== "string" || typeof file.amounts !== "object" || file.amounts === null) throw new Error(`${FILE} needs sourceNote and amounts.`);
  const { questions, count } = buildQuestions(file.amounts as Record<string, string>);

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI isn't set.");
  const dbName = process.env.MONGODB_DB?.trim();
  await mongoose.connect(uri, dbName ? { dbName } : {});
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error("No database connection.");
    if (db.databaseName !== DEV_DATABASE) throw new Error(`Refusing to run on "${db.databaseName}". This script only writes to ${DEV_DATABASE}.`);
    const tables = db.collection<{ _id: string } & Record<string, unknown>>("costRateTables");
    const { country, currency, cityTiers, categories } = UK_COST_STRUCTURE;

    const published = await tables.findOne({ country, status: "published" }, { sort: { version: -1 }, projection: { version: 1 } });
    if (published) {
      console.log(`${DEV_DATABASE} already has published UK rates (version ${String(published.version)}). Nothing changed.`);
      return;
    }
    const now = new Date();
    await tables.insertOne({
      _id: randomUUID(),
      country,
      currency,
      version: 1,
      status: "published",
      effectiveFrom: now,
      sourceNote: `${file.sourceNote} Loaded into ${DEV_DATABASE} by ${MARK}.`,
      cityTiers: cityTiers.map(({ key, label }) => ({ key, label })),
      categories: categories.map(({ key, label }) => ({ key, label })),
      questions,
      publishedBy: null,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`Seeded ${DEV_DATABASE}: UK living-cost rates version 1 (${count} amounts), live from now.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
