import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";

import { budgetsMicro } from "./spend";
import { InFlightModel, JobLockModel, PAID_PROVIDERS, type PaidProvider, SpendCounterModel, type SpendCounterRecord, UsageModel } from "./spend.model";

type Deps = Pick<ServerDeps, "env" | "clock" | "email">;

/** GUARD-13 thresholds (percent of the monthly budget). */
export const BUDGET_ALERTS = [50, 80, 100] as const;
/** A spike: an hour above 3× the trailing 24-hour average, and at least $0.50. */
const SPIKE_FACTOR = 3;
const SPIKE_FLOOR_MICRO = 500_000;

const LABELS: Record<PaidProvider, string> = { ai: "AI", speech: "Speech", email: "Email" };
const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

async function tellAdmins(title: string, message: string, deps: Deps): Promise<void> {
  const admins = await UserModel.find({ role: op({ $in: ["admin", "super_admin"] as Role[] }), status: "active" }, { _id: 1 }).lean();
  const ids: string[] = [];
  for (const admin of admins) ids.push(...(await notify(admin._id, "account.notice", { title, message }, deps)).deliveryIds);
  await sendQueuedEmails(ids, deps);
}

async function costBetween(provider: PaidProvider, from: Date, to: Date): Promise<number> {
  const [row] = await UsageModel.aggregate<{ total: number }>([{ $match: { provider, at: { $gte: from, $lt: to } } }, { $group: { _id: null, total: { $sum: "$costMicro" } } }]);
  return row?.total ?? 0;
}

/**
 * Hourly: budget alerts at 50/80/100% (each once a month, claimed atomically),
 * spike alerts (each once per hour) and housekeeping (GUARD-11).
 */
export async function runGuardJob(deps: Deps): Promise<{ budgetAlerts: number; spikes: number }> {
  const now = deps.clock.now();
  const month = now.toISOString().slice(0, 7);
  const budgets = await budgetsMicro();
  let budgetAlerts = 0;
  for (const provider of PAID_PROVIDERS) {
    const counter = await SpendCounterModel.findById(`${provider}:${month}`).lean<SpendCounterRecord>();
    const budget = budgets[provider];
    if (!counter || budget <= 0) continue;
    const percent = (counter.committedMicro / budget) * 100;
    const reached = BUDGET_ALERTS.filter((threshold) => percent >= threshold && !counter.alerted.includes(threshold));
    if (reached.length === 0) continue;
    const top = Math.max(...reached);
    const claimed = await SpendCounterModel.updateOne({ _id: counter._id, alerted: op({ $ne: top }) }, { $addToSet: { alerted: op({ $each: reached }) } });
    if (claimed.modifiedCount === 0) continue;
    const stopped = top >= 100 && provider !== "email";
    await tellAdmins(
      `${LABELS[provider]} spending at ${top}% of budget`,
      `${LABELS[provider]} has used ${usd(counter.committedMicro)} of ${usd(budget)} this month.${stopped ? " Paid calls are now stopped until the budget is raised in Settings." : ""}`,
      deps,
    );
    await recordAudit({ actor: { type: "system", job: "guard" }, action: "guard.budget_alert", targetType: "provider", targetId: provider, after: { month, percent: top } });
    budgetAlerts += 1;
  }

  let spikes = 0;
  const hourStart = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
  const lastHour = new Date(hourStart.getTime() - HOUR_MS);
  for (const provider of PAID_PROVIDERS) {
    const recent = await costBetween(provider, lastHour, hourStart);
    if (recent < SPIKE_FLOOR_MICRO) continue;
    const trailing = (await costBetween(provider, new Date(lastHour.getTime() - 24 * HOUR_MS), lastHour)) / 24;
    if (recent <= SPIKE_FACTOR * trailing) continue;
    const key = `${provider}:${lastHour.toISOString().slice(0, 13)}`;
    if (await AuditEntryModel.exists({ action: "guard.spike_alert", targetId: key })) continue;
    await recordAudit({ actor: { type: "system", job: "guard" }, action: "guard.spike_alert", targetType: "provider", targetId: key, after: { recentMicro: recent, trailingHourlyMicro: Math.round(trailing) } });
    await tellAdmins(`Unusual ${LABELS[provider]} spending`, `${LABELS[provider]} cost ${usd(recent)} in the last hour, more than ${SPIKE_FACTOR}× the usual ${usd(trailing)}. Check for abuse or a bug; the kill switch is in Settings.`, deps);
    spikes += 1;
  }

  // GUARD-11 housekeeping: empty in-flight records, expired job locks, counters older than two years.
  await InFlightModel.deleteMany({ entries: op({ $size: 0 }) });
  await JobLockModel.deleteMany({ expiresAt: op({ $lt: new Date(now.getTime() - HOUR_MS) }) });
  const twoYearsAgo = new Date(now);
  twoYearsAgo.setUTCFullYear(twoYearsAgo.getUTCFullYear() - 2);
  await SpendCounterModel.deleteMany({ month: op({ $lt: twoYearsAgo.toISOString().slice(0, 7) }) });
  return { budgetAlerts, spikes };
}

const noInput = z.object({});

/** POST /api/v1/jobs/guard, hourly, with the job secret. */
export const guardJobDefinition = {
  name: "jobs.guard",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runGuardJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { budgetAlerts: number; spikes: number }>;

// ─── Dashboard (GUARD-12) ──────────────────────────────────────────────────

export type SpendSummary = {
  month: string;
  providers: { provider: PaidProvider; label: string; spentMicro: number; budgetMicro: number; percent: number }[];
  daily: { day: string; ai: number; speech: number; email: number }[];
  topUsers: { userId: string; name: string; costMicro: number }[];
};

export async function spendSummary(now: Date): Promise<SpendSummary> {
  const month = now.toISOString().slice(0, 7);
  const budgets = await budgetsMicro();
  const counters = await SpendCounterModel.find({ month }).lean<SpendCounterRecord[]>();
  const since = new Date(now.getTime() - 14 * 24 * HOUR_MS);
  const daily = await UsageModel.aggregate<{ _id: { day: string; provider: PaidProvider }; total: number }>([
    { $match: { at: { $gte: since } } },
    { $group: { _id: { day: { $dateToString: { format: "%Y-%m-%d", date: "$at" } }, provider: "$provider" }, total: { $sum: "$costMicro" } } },
  ]);
  const monthStart = new Date(`${month}-01T00:00:00Z`);
  const top = await UsageModel.aggregate<{ _id: string; total: number }>([
    { $match: { at: { $gte: monthStart }, userId: { $ne: null } } },
    { $group: { _id: "$userId", total: { $sum: "$costMicro" } } },
    { $sort: { total: -1 } },
    { $limit: 20 },
  ]);
  const names = await UserModel.find({ _id: op({ $in: top.map((row) => row._id) }) }, { name: 1 }).lean();
  const days = [...new Set(daily.map((row) => row._id.day))].sort().reverse();
  return {
    month,
    providers: PAID_PROVIDERS.map((provider) => {
      const spentMicro = counters.find((counter) => counter.provider === provider)?.committedMicro ?? 0;
      return { provider, label: LABELS[provider], spentMicro, budgetMicro: budgets[provider], percent: budgets[provider] > 0 ? Math.round((spentMicro / budgets[provider]) * 100) : 0 };
    }),
    daily: days.map((day) => {
      const of = (provider: PaidProvider) => daily.find((row) => row._id.day === day && row._id.provider === provider)?.total ?? 0;
      return { day, ai: of("ai"), speech: of("speech"), email: of("email") };
    }),
    topUsers: top.map((row) => ({ userId: row._id, name: names.find((user) => user._id === row._id)?.name ?? "Deleted user", costMicro: row.total })),
  };
}
