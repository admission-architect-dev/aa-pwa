import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { isForSale } from "@/features/payments/server/catalog";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { RIASEC } from "../riasec";
import { PsyBankModel } from "../server/psy.model";
import { activeBank, type FullReport, latestReport, type SummaryReport } from "../server/psy";
import { BankForm, CareerTestRunner, ExplainButton, UnlockButton } from "./career-test";

/** `forSale`: the full report can be bought now, so the student sees the link to buy it. */
export function Report({ report, staff, forSale = false }: { report: SummaryReport | FullReport; staff: boolean; forSale?: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-card border border-line bg-surface p-5">
        <p className="text-sm text-ink-muted">Your Holland code</p>
        <p className="text-4xl font-bold tracking-widest">{report.code}</p>
        <p className="mt-1 text-sm text-ink-muted">Taken {report.createdAt.slice(0, 10)}. This shows what you enjoy, not what you&apos;re able to do.</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {report.top.map((type, index) => (
          <li key={type.type} className="rounded-card border border-line bg-surface p-4">
            <p className="text-sm text-ink-muted">#{index + 1}</p>
            <p className="font-semibold">{type.name}</p>
            <p className="mt-1 text-sm">{type.summary}</p>
          </li>
        ))}
      </ol>
      {report.full ? (
        <>
          <section aria-labelledby="scores" className="flex flex-col gap-2">
            <h2 id="scores" className="text-lg font-semibold">
              All six interests
            </h2>
            <ul className="flex flex-col gap-2">
              {RIASEC.map((type) => (
                <li key={type} className="grid grid-cols-[2rem_1fr_3rem] items-center gap-2 text-sm">
                  <span className="font-semibold">{type}</span>
                  <span className="h-3 rounded-full bg-canvas" role="presentation">
                    <span className="block h-3 rounded-full bg-brand" style={{ width: `${report.percent[type]}%` }} />
                  </span>
                  <span>{report.percent[type]}%</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="careers" className="flex flex-col gap-2">
            <h2 id="careers" className="text-lg font-semibold">
              Careers that often suit this code
            </h2>
            <ul className="list-disc pl-5">
              {report.careers.map((career) => (
                <li key={career}>{career}</li>
              ))}
            </ul>
            <p className="text-sm">
              Subjects to explore:{" "}
              {report.subjects.map((subject, index) => (
                <span key={subject.key}>
                  {index > 0 ? ", " : ""}
                  {subject.label}
                </span>
              ))}
              .{" "}
              {!staff ? (
                <Link href="/university-finder" className="font-semibold text-brand-strong underline">
                  Find courses
                </Link>
              ) : null}
            </p>
          </section>
          <section aria-labelledby="explanation" className="flex flex-col gap-2">
            <h2 id="explanation" className="text-lg font-semibold">
              Personal explanation
            </h2>
            {report.explanation ? <p className="whitespace-pre-line rounded-card bg-brand-soft p-4 text-sm">{report.explanation}</p> : <ExplainButton resultId={report.id} />}
          </section>
        </>
      ) : staff ? (
        <UnlockButton resultId={report.id} />
      ) : (
        <div className="rounded-card border border-dashed border-line-strong p-4 text-sm">
          The full report adds your scores for all six interests, matching careers and subjects, and a personal explanation. Ask your counsellor to unlock it
          {forSale ? (
            <>
              , or{" "}
              <Link href="/payments" className="font-semibold text-brand-strong underline">
                get the full report
              </Link>
            </>
          ) : null}
          .
        </div>
      )}
    </div>
  );
}

/** The student's page: their latest result, or the test. `?retake=1` shows the test again. */
export async function CareerTestHome({ user, retake }: { user: SessionUser; retake: boolean }) {
  const now = getServerDeps().clock.now();
  const [report, forSale] = await Promise.all([latestReport(user, user.id, now), isForSale(["psy_full_report"], now)]);
  if (report && !retake) {
    return (
      <div className="mt-6 flex flex-col gap-6">
        <Report report={report} staff={false} forSale={forSale} />
        <p>
          <Link href="/career-test?retake=1" className="text-sm underline">
            Take the test again
          </Link>
        </p>
      </div>
    );
  }
  const bank = await activeBank();
  return (
    <div className="mt-6">
      <CareerTestRunner bankVersion={bank.version} items={bank.items} />
    </div>
  );
}

export async function StaffCareerReport({ user, studentId }: { user: SessionUser; studentId: string }) {
  if (!/^[\w-]{1,64}$/.test(studentId)) notFound();
  const report = await latestReport(user, studentId, getServerDeps().clock.now());
  if (!report) return <EmptyState title="No result yet" description="This student hasn't taken the career test, or you aren't their counsellor." />;
  return (
    <div className="mt-6">
      <Report report={report} staff />
    </div>
  );
}

export async function CareerTestBankAdmin() {
  const [bank, versions] = await Promise.all([activeBank(), PsyBankModel.find({}, { items: 0 }).sort({ createdAt: -1 }).lean()]);
  return (
    <div className="mt-6 flex flex-col gap-8">
      <p>
        Active version: <span className="font-semibold">{bank.version}</span> ({bank.items.length} statements)
        {bank.version.startsWith("starter") ? " · a starter bank written for this platform; replace it with the validated bank from the earlier app." : ""}
      </p>
      {versions.length > 0 ? (
        <ul className="text-sm">
          {versions.map((version) => (
            <li key={version._id}>
              {version._id} {version.active ? "(active)" : ""} · {version.createdAt.toISOString().slice(0, 10)} · {version.note}
            </li>
          ))}
        </ul>
      ) : null}
      <BankForm />
    </div>
  );
}
