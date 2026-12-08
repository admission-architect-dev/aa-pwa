import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AuditFilters } from "@/features/admin/components/audit-filters";
import { auditActionLabel, auditActorLabel } from "@/features/admin/components/audit-labels";
import { ROLE_WORDS } from "@/features/admin/components/user-list";
import { listAudit } from "@/features/admin/server/reports";
import { requirePermission } from "@/lib/auth/require";
import { formatDateTime } from "@/lib/time/format-date";

export const metadata: Metadata = { title: "Audit log", description: "Every sensitive action, newest first." };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Audit({ searchParams }: Props) {
  await requirePermission("audit:read");
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? params[key] : "");
  const rows = await listAudit({ action: text("action"), targetId: text("targetId"), actorId: text("actorId"), before: text("before") });
  const last = rows.at(-1);
  return (
    <>
      <AuditFilters values={{ action: text("action"), targetId: text("targetId"), actorId: text("actorId") }} />
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[48rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="py-2 pr-3">When</th>
              <th className="pr-3">Who</th>
              <th className="pr-3">Action</th>
              <th className="pr-3">Target</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line align-top">
                <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(row.at)}</td>
                <td className="pr-3">
                  {/* B17: the person's name and role; the id stays for the search boxes. */}
                  {row.actorName ? (
                    <>
                      <span className="block">
                        {row.actorName} · {ROLE_WORDS[row.actorRole as keyof typeof ROLE_WORDS] ?? row.actorRole}
                      </span>
                      <span className="block font-mono text-xs break-all text-ink-muted">{row.actorId}</span>
                    </>
                  ) : (
                    auditActorLabel(row.actor)
                  )}
                </td>
                <td className="pr-3">
                  <span className="block font-mono">{row.action}</span>
                  {auditActionLabel(row.action) !== row.action ? <span className="block text-ink-muted">{auditActionLabel(row.action)}</span> : null}
                </td>
                <td className="pr-3">
                  {row.targetName ? (
                    <>
                      <span className="block">User: {row.targetName}</span>
                      <span className="block font-mono text-xs break-all text-ink-muted">{row.targetId}</span>
                    </>
                  ) : (
                    row.target
                  )}
                </td>
                <td className="max-w-md break-words font-mono text-xs">
                  {row.before ? `before ${JSON.stringify(row.before)} ` : ""}
                  {row.after ? `after ${JSON.stringify(row.after)}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {last && rows.length === 100 ? (
        <p className="mt-4">
          <Link href={`/admin/audit?${new URLSearchParams({ action: text("action"), targetId: text("targetId"), actorId: text("actorId"), before: last.at }).toString()}`}>Older entries</Link>
        </p>
      ) : null}
    </>
  );
}

export default function AuditPage(props: Props) {
  return (
    <>
      <PageHeader title="Audit log" description="Every sensitive action, newest first. Entries cannot be changed or removed." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Audit searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
