import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { FirstVisitTour } from "@/features/help/components/help-views";
import { formatMoney } from "@/features/payments/money";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { adminDashboard, counsellorDashboard, parentDashboard, studentDashboard } from "../server/dashboards";

const now = () => getServerDeps().clock.now();
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

function Panel({ id, title, href, linkText, children }: { id: string; title: string; href?: string; linkText?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {href ? (
          <Link href={href} className="text-sm font-semibold text-brand-strong underline">
            {linkText ?? "See all"}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const muted = (text: string) => <p className="text-sm text-ink-muted">{text}</p>;

// ─── Student ───────────────────────────────────────────────────────────────

export async function StudentHome({ user }: { user: SessionUser }) {
  const data = await studentDashboard(user, now());
  return (
    <>
      <FirstVisitTour user={user} />
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel id="next" title="Next steps">
          {data.nextSteps.length === 0 ? (
            muted("You're on track. Keep an eye on your deadlines.")
          ) : (
            <ol className="flex flex-col gap-2">
              {data.nextSteps.map((step) => (
                <li key={step.href}>
                  <Link href={step.href} className="font-semibold underline">
                    {step.label}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel id="deadlines" title="Deadlines" href="/command-center">
          {data.deadlines.length === 0 ? muted("No deadlines in the next 60 days.") : null}
          <ul className="flex flex-col gap-2 text-sm">
            {data.deadlines.map((deadline) => (
              <li key={`${deadline.href}-${deadline.date}`} className="flex justify-between gap-2">
                <Link href={deadline.href} className="underline">
                  {deadline.label}
                </Link>
                <span className={deadline.daysLeft <= 7 ? "font-semibold text-danger" : "text-ink-muted"}>{deadline.daysLeft === 0 ? "today" : `${deadline.daysLeft} days`}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="documents" title="Documents" href="/documents">
          <p>
            <span className="text-2xl font-semibold">
              {data.documents.approved}/{data.documents.required}
            </span>{" "}
            required documents approved
          </p>
        </Panel>
        <Panel id="applications" title="Applications" href="/command-center">
          <p className="text-sm">
            {data.applications.total} tracked · {data.applications.submitted} submitted · {data.applications.offers} offer{data.applications.offers === 1 ? "" : "s"}
          </p>
        </Panel>
        <Panel id="sessions" title="Upcoming sessions" href="/mentorship">
          {data.sessions.length === 0 ? muted("No sessions booked.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.sessions.map((session) => (
              <li key={session.id}>
                {when(session.startAt)} · {session.name} with {session.withName}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="scores" title="Test scores" href="/mock-tests">
          {data.scores.length === 0 ? muted("No scores yet. Try a mock test.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.scores.map((score) => (
              <li key={score.exam}>
                {score.exam}: <span className="font-semibold">{score.score}</span> <span className="text-ink-muted">({score.source.replace("_", " ")})</span>
              </li>
            ))}
          </ul>
        </Panel>
        {data.internships.length > 0 ? (
          <Panel id="internships" title="Internships" href="/internships">
            <ul className="flex flex-col gap-1 text-sm">
              {data.internships.map((internship) => (
                <li key={internship.id}>
                  <Link href={`/internships/enrolments/${internship.id}`} className="underline">
                    {internship.title}
                  </Link>{" "}
                  · {internship.completion}% done{internship.atRisk ? <span className="ml-1 font-semibold text-danger">· falling behind</span> : null}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        <Panel id="assistant" title="Questions?" href="/ai-assistant" linkText="Ask the AI assistant">
          {muted("Answers from our published guides, or a labelled general answer, any time. A counsellor can take over when you need a person.")}
        </Panel>
      </div>
    </>
  );
}

// ─── Parent ────────────────────────────────────────────────────────────────

export async function ParentHome({ user }: { user: SessionUser }) {
  const data = await parentDashboard(user, now());
  if (data.children.length === 0) return <EmptyState title="No linked students" description="Once you approve your child's account, their progress appears here." />;
  return (
    <>
      <FirstVisitTour user={user} />
      <div className="mt-6 flex flex-col gap-6">
        {data.children.map((child) => (
          <section key={child.id} aria-label={child.name} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <h2 className="text-lg font-semibold">{child.name}</h2>
            <p className="text-sm">
              Applications: {child.applications.total} tracked · {child.applications.submitted} submitted · {child.applications.offers} offers
            </p>
            <div>
              <h3 className="font-semibold">Upcoming sessions</h3>
              {child.sessions.length === 0 ? muted("None booked.") : null}
              <ul className="text-sm">
                {child.sessions.map((session) => (
                  <li key={session.id}>
                    {when(session.startAt)} · {session.name} with {session.withName}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Payments</h3>
              {child.payments.length === 0 ? muted("None yet.") : null}
              <ul className="text-sm">
                {child.payments.map((payment) => (
                  <li key={payment.id}>
                    {payment.paidAt} · {payment.label} · {formatMoney(payment.totalMinor, payment.currency)}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
        {muted("You see progress, sessions and payments. Your child's private chats, notes and documents stay private.")}
      </div>
    </>
  );
}

// ─── Counsellor ────────────────────────────────────────────────────────────

export async function CounsellorHome({ user }: { user: SessionUser }) {
  const data = await counsellorDashboard(user, now());
  return (
    <>
      <FirstVisitTour user={user} />
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel id="leads" title="New enquiries" href="/mentor/leads">
          {data.leads.length === 0 ? muted("No new enquiries assigned to you.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.leads.map((lead) => (
              <li key={lead.id} className="flex justify-between gap-2">
                <Link href={`/mentor/leads/${lead.id}`} className="underline">
                  {lead.name}
                </Link>
                <span className={lead.hoursLeft <= 4 ? "font-semibold text-danger" : "text-ink-muted"}>{lead.hoursLeft <= 0 ? "overdue" : `${lead.hoursLeft} h left`}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="today" title="Today's sessions" href="/mentor/bookings">
          {data.today.length === 0 ? muted("Nothing today.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.today.map((session) => (
              <li key={session.id}>
                {when(session.startAt)} · {session.name} with {session.withName}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="documents" title="Documents to approve">
          {data.documentsToReview.length === 0 ? muted("Nothing waiting.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.documentsToReview.map((document) => (
              <li key={document.documentId}>
                <Link href={`/mentor/students/${document.studentId}`} className="underline">
                  {document.studentName}
                </Link>{" "}
                · {document.typeKey.replace(/-/g, " ")}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="deadlines" title="Application deadlines (next 14 days)">
          {data.deadlines.length === 0 ? muted("None coming up.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.deadlines.map((deadline) => (
              <li key={deadline.applicationId}>
                <Link href={`/mentor/applications/${deadline.applicationId}`} className="underline">
                  {deadline.studentName}: {deadline.universityName}
                </Link>{" "}
                · {deadline.deadline}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="students" title={`Your students (${data.students.length})`} href="/mentor/students">
          {data.students.length === 0 ? muted("Students appear here after their first session with you.") : null}
          <ul className="flex flex-col gap-1 text-sm">
            {data.students.map((student) => (
              <li key={student.id}>
                <Link href={`/mentor/students/${student.id}`} className="underline">
                  {student.name}
                </Link>
                {student.inactive ? <span className="ml-1 text-ink-muted">· inactive for 30+ days</span> : null}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

// ─── Admin / Super Admin ───────────────────────────────────────────────────

export async function AdminHome({ user }: { user: SessionUser }) {
  const data = await adminDashboard(user, now());
  return (
    <>
      <FirstVisitTour user={user} />
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {data.tiles.map((tile) => (
          <li key={tile.label}>
            <Link href={tile.href} className={`flex flex-col rounded-card border p-4 hover:bg-brand-soft ${tile.warn ? "border-danger/50" : "border-line"} bg-surface`}>
              <span className={`text-2xl font-semibold ${tile.warn ? "text-danger" : ""}`}>{tile.value}</span>
              <span className="text-sm text-ink-muted">{tile.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data.superAdmin ? (
        <section aria-labelledby="super" className="mt-8 flex flex-col gap-3">
          <h2 id="super" className="text-lg font-semibold">
            Super Admin
          </h2>
          <p className="text-sm">
            AI and service spending this month:{" "}
            {data.superAdmin.spend.map((provider, index) => (
              <span key={provider.label} className={provider.percent >= 80 ? "font-semibold text-danger" : ""}>
                {index > 0 ? " · " : ""}
                {provider.label} {provider.percent}%
              </span>
            ))}
          </p>
          <p className="flex flex-wrap gap-4 text-sm font-semibold">
            <Link href="/admin/spend" className="text-brand-strong underline">
              Spending
            </Link>
            <Link href="/admin/settings" className="text-brand-strong underline">
              Settings and kill switch
            </Link>
            <Link href="/admin/users" className="text-brand-strong underline">
              Roles and access
            </Link>
            <Link href="/admin/payments/catalog" className="text-brand-strong underline">
              Prices and coupons
            </Link>
            <Link href="/admin/audit" className="text-brand-strong underline">
              Audit log
            </Link>
            <Link href="/admin/reports" className="text-brand-strong underline">
              Business reports
            </Link>
          </p>
          <p className="text-sm text-ink-muted">Do day-to-day work from an Admin account; keep this one for the changes only a Super Admin can make.</p>
        </section>
      ) : null}
    </>
  );
}
