import "server-only";

import { randomUUID } from "node:crypto";

import { getSettings } from "@/features/settings/server/settings";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";

import { InFlightModel, type PaidProvider, SpendCounterModel, UsageModel, type UsageRecord } from "./spend.model";

/**
 * Estimated prices in micro-USD, used for budgets and the spend dashboard
 * (GUARD-12). Groq's paid on-demand prices for the configured models; Resend
 * per email above the free tier. Reconcile monthly against invoices (R86).
 */
export const PRICES = {
  aiPerThousandTokens: 400, // ~$0.40 per million tokens, input and output blended
  speechPerSecond: 31, // ~$0.111 per audio hour
  perEmail: 400, // ~$0.40 per thousand emails
} as const;

export const MAX_IN_FLIGHT_PER_USER = 2;
const STALE_IN_FLIGHT_MS = 2 * MINUTE_MS;

export type Reservation = { provider: PaidProvider; month: string; estimateMicro: number; flightKey: string | null; flightId: string };

const monthOf = (now: Date) => now.toISOString().slice(0, 7);
const counterId = (provider: PaidProvider, month: string) => `${provider}:${month}`;

/** Monthly budget per provider in micro-USD, from settings (whole dollars). */
export async function budgetsMicro(): Promise<Record<PaidProvider, number>> {
  const settings = await getSettings();
  return { ai: settings["guard.budgetAiUsd"] * 1_000_000, speech: settings["guard.budgetSpeechUsd"] * 1_000_000, email: settings["guard.budgetEmailUsd"] * 1_000_000 };
}

/** GUARD-14: the switch (setting or PAID_CALLS_OFF) blocks every paid call, or one provider. */
export async function isSwitchedOff(provider: PaidProvider, env: Pick<ServerDeps["env"], "paidCallsOff">): Promise<boolean> {
  if (env.paidCallsOff) return true;
  const settings = await getSettings();
  return settings["guard.paidCallsOff"] || (settings["guard.providersOff"] as readonly string[]).includes(provider);
}

const unavailable = () => new AppError("DEPENDENCY_UNAVAILABLE", "This feature is temporarily unavailable. Please try again later.");

/**
 * GUARD-05/07/13/14, before any paid call:
 * 1. refuse if switched off;
 * 2. take one of the user's in-flight slots (at most 2 at once);
 * 3. reserve the estimate against the month's budget with one conditional
 *    update, so 20 parallel calls with room for 1 make exactly 1 call.
 * Release with `releaseSpend` on a temporary failure, or settle with `settleSpend`.
 */
export async function reserveSpend(provider: PaidProvider, estimateMicro: number, userId: string | null, deps: Pick<ServerDeps, "env" | "clock">): Promise<Reservation> {
  if (await isSwitchedOff(provider, deps.env)) throw unavailable();
  const now = deps.clock.now();
  const flightId = randomUUID();
  let flightKey: string | null = null;
  if (userId) {
    flightKey = `${userId}:${provider}`;
    await InFlightModel.updateOne({ _id: flightKey }, { $pull: { entries: { at: op({ $lt: new Date(now.getTime() - STALE_IN_FLIGHT_MS) }) } } }, { upsert: true });
    const slot = await InFlightModel.updateOne(
      { _id: flightKey, [`entries.${MAX_IN_FLIGHT_PER_USER - 1}`]: op({ $exists: false }) },
      { $push: { entries: { id: flightId, at: now } } },
    );
    if (slot.modifiedCount === 0) throw new AppError("RATE_LIMITED", "Please wait for your last request to finish.");
  }
  const month = monthOf(now);
  const cap = (await budgetsMicro())[provider];
  await SpendCounterModel.updateOne({ _id: counterId(provider, month) }, { $setOnInsert: { provider, month, committedMicro: 0, alerted: [] } }, { upsert: true });
  const reserved = await SpendCounterModel.updateOne(
    { _id: counterId(provider, month), committedMicro: op({ $lte: cap - estimateMicro }) },
    { $inc: { committedMicro: estimateMicro } },
  );
  if (reserved.modifiedCount === 0) {
    if (flightKey) await InFlightModel.updateOne({ _id: flightKey }, { $pull: { entries: { id: flightId } } });
    throw unavailable();
  }
  return { provider, month, estimateMicro, flightKey, flightId };
}

async function freeSlot(reservation: Reservation): Promise<void> {
  if (reservation.flightKey) await InFlightModel.updateOne({ _id: reservation.flightKey }, { $pull: { entries: { id: reservation.flightId } } });
}

/** A temporary failure: give the reserved budget back. */
export async function releaseSpend(reservation: Reservation): Promise<void> {
  await SpendCounterModel.updateOne({ _id: counterId(reservation.provider, reservation.month) }, { $inc: { committedMicro: -reservation.estimateMicro } });
  await freeSlot(reservation);
}

/** The call happened: swap the estimate for the real cost and write the usage record (GUARD-12). */
export async function settleSpend(reservation: Reservation, usage: Omit<UsageRecord, "_id" | "provider" | "at">, now: Date): Promise<void> {
  await SpendCounterModel.updateOne({ _id: counterId(reservation.provider, reservation.month) }, { $inc: { committedMicro: usage.costMicro - reservation.estimateMicro } });
  await UsageModel.create([{ ...usage, provider: reservation.provider, at: now }]);
  await freeSlot(reservation);
}

/** Emails aren't blocked (people must get password resets), only counted (R86). */
export async function recordEmailUsage(feature: string, userId: string | null, count: number, now: Date): Promise<void> {
  if (count <= 0) return;
  const month = monthOf(now);
  const costMicro = count * PRICES.perEmail;
  await SpendCounterModel.updateOne({ _id: counterId("email", month) }, { $setOnInsert: { provider: "email", month, alerted: [] }, $inc: { committedMicro: costMicro } }, { upsert: true });
  await UsageModel.create([{ provider: "email", feature, userId, units: count, unitKind: "emails", costMicro, ok: true, at: now }]);
}
