import "server-only";

import type { ClientSession } from "mongoose";

import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { DAY_MS } from "@/lib/time/clock";

import { FEATURE_KEYS, type FeatureKey } from "../constants/payment.constants";
import { EntitlementModel, type EntitlementRecord, type ProductGrant } from "./payment.model";

/** Live = started, not expired, not revoked, and (if counted) not used up. */
function liveFilter(userId: string, featureKey: FeatureKey, now: Date, scope?: string | null) {
  return {
    userId,
    featureKey,
    revokedAt: null,
    startsAt: op({ $lte: now }),
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: op({ $gt: now }) }] },
      { $or: [{ quantity: null }, { $expr: op({ $lt: ["$used", "$quantity"] }) }] },
      ...(scope === undefined ? [] : [{ scope }]),
    ],
  };
}

export async function hasEntitlement(userId: string, featureKey: FeatureKey, now: Date, scope?: string | null): Promise<boolean> {
  return Boolean(await EntitlementModel.exists(liveFilter(userId, featureKey, now, scope)));
}

/**
 * PAY-05 guard: protected endpoints call this. Answers 402 ENTITLEMENT_REQUIRED
 * when the user has nothing live for the feature.
 */
export async function requireEntitlement(userId: string, featureKey: FeatureKey, now: Date, scope?: string | null): Promise<void> {
  if (!(await hasEntitlement(userId, featureKey, now, scope))) {
    throw new AppError("ENTITLEMENT_REQUIRED", `You need ${FEATURE_KEYS[featureKey].toLowerCase()} to use this.`);
  }
}

/**
 * Uses one unit of a counted entitlement (e.g. a session credit) with one atomic
 * conditional update, so parallel requests can't use the same credit twice.
 * The soonest-expiring entitlement is used first. Unlimited ones aren't consumed.
 */
export async function consumeEntitlement(
  userId: string,
  featureKey: FeatureKey,
  now: Date,
  session?: ClientSession,
  scope?: string | null,
): Promise<{ entitlementId: string }> {
  const candidates = await EntitlementModel.find(liveFilter(userId, featureKey, now, scope))
    .sort({ expiresAt: 1, _id: 1 })
    .session(session ?? null)
    .lean();
  for (const candidate of candidates) {
    if (candidate.quantity === null) return { entitlementId: candidate._id };
    const updated = await EntitlementModel.updateOne(
      { _id: candidate._id, revokedAt: null, used: op({ $lt: candidate.quantity }) },
      { $inc: { used: 1 } },
      { session },
    );
    if (updated.modifiedCount === 1) return { entitlementId: candidate._id };
  }
  throw new AppError("ENTITLEMENT_REQUIRED", `You need ${FEATURE_KEYS[featureKey].toLowerCase()} to use this.`);
}

/** Gives a used unit back (e.g. a session cancelled in time). */
export async function returnEntitlementUnit(entitlementId: string, session?: ClientSession): Promise<void> {
  await EntitlementModel.updateOne({ _id: entitlementId, used: op({ $gt: 0 }) }, { $inc: { used: -1 } }, { session });
}

/** Grants what a product gives, when its order is paid. */
export async function grantFromProduct(
  userId: string,
  grants: readonly ProductGrant[],
  orderId: string,
  now: Date,
  session: ClientSession,
  options: { scope?: string | null; extendExisting?: boolean } = {},
): Promise<void> {
  for (const grant of grants) {
    let startsAt = now;
    // Subscriptions renew from the end of the current period, not from today.
    if (options.extendExisting && grant.validityDays !== null) {
      const current = await EntitlementModel.findOne({ userId, featureKey: grant.featureKey, revokedAt: null, expiresAt: op({ $gt: now }) })
        .sort({ expiresAt: -1 })
        .session(session)
        .lean();
      if (current?.expiresAt) startsAt = current.expiresAt;
    }
    await EntitlementModel.create(
      [
        {
          userId,
          featureKey: grant.featureKey,
          quantity: grant.quantity,
          used: 0,
          scope: options.scope ?? null,
          startsAt,
          expiresAt: grant.validityDays === null ? null : new Date(startsAt.getTime() + grant.validityDays * DAY_MS),
          sourceOrderId: orderId,
          revokedAt: null,
          reminderSentAt: null,
          createdAt: now,
        },
      ],
      { session },
    );
  }
}

/** PAY-06: a refund revokes what the order granted. */
export async function revokeForOrder(orderId: string, now: Date, session: ClientSession): Promise<number> {
  const result = await EntitlementModel.updateMany({ sourceOrderId: orderId, revokedAt: null }, { $set: { revokedAt: now } }, { session });
  return result.modifiedCount;
}

export type EntitlementView = {
  id: string;
  featureKey: FeatureKey;
  label: string;
  remaining: number | null;
  expiresAt: string | null;
};

export async function listLiveEntitlements(userId: string, now: Date): Promise<EntitlementView[]> {
  const records: EntitlementRecord[] = await EntitlementModel.find({
    userId,
    revokedAt: null,
    $or: [{ expiresAt: null }, { expiresAt: op({ $gt: now }) }],
  })
    .sort({ expiresAt: 1 })
    .lean();
  return records
    .filter((record) => record.quantity === null || record.used < record.quantity)
    .map((record) => ({
      id: record._id,
      featureKey: record.featureKey,
      label: FEATURE_KEYS[record.featureKey],
      remaining: record.quantity === null ? null : record.quantity - record.used,
      expiresAt: record.expiresAt?.toISOString() ?? null,
    }));
}
