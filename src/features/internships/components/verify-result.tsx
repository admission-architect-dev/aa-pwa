"use client";

import { useEffect, useState } from "react";

import { EmptyState } from "@/components/feedback/empty-state";

type Verified = { studentName: string; programme: string; partner: string; startDate: string; endDate: string; hours: number; status: "valid" | "revoked"; revokedOn: string | null };
type State = { kind: "loading" } | { kind: "found"; data: Verified } | { kind: "missing" } | { kind: "limited" } | { kind: "error" };

/**
 * Asks the public, rate-limited verification endpoint (VINT-07), so repeated
 * guessing from one visitor is throttled. Shows only the minimum fields.
 */
export function VerifyResult({ code }: { code: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/certificates/verify?code=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 404) return setState({ kind: "missing" });
        if (response.status === 429) return setState({ kind: "limited" });
        if (!response.ok) return setState({ kind: "error" });
        setState({ kind: "found", data: (await response.json()) as Verified });
      })
      .catch(() => !cancelled && setState({ kind: "error" }));
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (state.kind === "loading") return <p role="status" className="mt-8 text-ink-muted">Checking certificate…</p>;
  if (state.kind === "missing") return <EmptyState title="Not found" description="No certificate has this ID. Check it was typed exactly as printed." />;
  if (state.kind === "limited") return <EmptyState title="Too many checks" description="Please wait a while before checking more certificates." />;
  if (state.kind === "error") return <EmptyState title="Couldn't check right now" description="Please try again in a few minutes." />;
  const { data } = state;
  const valid = data.status === "valid";
  return (
    <div role="status" className={`mt-8 rounded-card border p-5 ${valid ? "border-success/40 bg-success/10" : "border-danger/40 bg-danger-soft"}`}>
      <p className="text-lg font-semibold">{valid ? "Valid certificate" : `Revoked${data.revokedOn ? ` on ${data.revokedOn}` : ""}`}</p>
      <dl className="mt-3 grid gap-1 sm:grid-cols-[10rem_1fr]">
        <dt className="text-ink-muted">Name</dt>
        <dd>{data.studentName}</dd>
        <dt className="text-ink-muted">Programme</dt>
        <dd>{data.programme}</dd>
        <dt className="text-ink-muted">Partner</dt>
        <dd>{data.partner}</dd>
        <dt className="text-ink-muted">Dates</dt>
        <dd>
          {data.startDate} to {data.endDate}
        </dd>
        <dt className="text-ink-muted">Hours</dt>
        <dd>{data.hours}</dd>
      </dl>
    </div>
  );
}
