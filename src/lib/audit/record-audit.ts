import type { ClientSession } from "mongoose";

import type { SessionUser } from "@/lib/auth/session";
import type { RequestMeta } from "@/lib/http/request-meta";

import { type AuditActor, AuditEntryModel } from "./audit-entry.model";

export type AuditRecordInput = {
  actor: AuditActor;
  action: string;
  targetType: string;
  targetId?: string | null;
  /** IP, user agent and requestId of the request that caused it. */
  meta?: RequestMeta | null;
  before?: unknown;
  after?: unknown;
};

/** The audit actor for a signed-in user (or a guest). */
export function actorOf(user: SessionUser | null): AuditActor {
  return user ? { type: "user", id: user.id, role: user.role } : { type: "guest" };
}

/**
 * Writes one audit entry (AUD-01). Pass the Mongo session when the audited
 * change runs in a transaction so the entry commits or rolls back with it.
 */
export async function recordAudit(input: AuditRecordInput, session?: ClientSession): Promise<void> {
  await AuditEntryModel.create(
    [
      {
        actor: input.actor,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        ip: input.meta?.ip ?? null,
        userAgent: input.meta?.userAgent ?? null,
        requestId: input.meta?.requestId ?? null,
        before: input.before ?? null,
        after: input.after ?? null,
      },
    ],
    { session },
  );
}
