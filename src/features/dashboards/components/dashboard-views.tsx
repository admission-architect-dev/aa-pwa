import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { inputClassName } from "@/components/forms/field-styles";
import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { auditActionLabel, auditActorLabel } from "@/features/admin/components/audit-labels";
import { summaryCounts } from "@/features/applications/constants";
import { listApplications } from "@/features/applications/server/applications";
import { listAudit } from "@/features/admin/server/reports";
import { DEFAULT_DOCUMENT_TYPES } from "@/features/document-vault/catalogue";
import { FirstVisitTour } from "@/features/help/components/help-views";
import { MAX_MESSAGE_CHARS } from "@/features/knowledge-base/constants/assistant.constants";
import { formatMoney } from "@/features/payments/money";
import { SCORE_SOURCE_LABELS, type ScoreSource } from "@/features/profiles/constants/profile.constants";
import { getOwnProfile } from "@/features/profiles/server/profile";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { adminDashboard, counsellorDashboard, parentDashboard, studentDashboard } from "../server/dashboards";

const now = () => getServerDeps().clock.now();
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

const muted = (text: string) => <p className="text-sm text-ink-muted">{text}</p>;

// ─── Student ───────────────────────────────────────────────────────────────

const CARD = "rounded-[22px] border border-line bg-surface p-5 sm:p-6";
const CARD_TITLE = "text-lg font-extrabold text-brand";
const CARD_LINK = "inline-flex min-h-11 items-center text-sm font-bold text-link underline-offset-2 hover:underline";

function DashCard({ id, title, href, linkText, className, children }: { id: string; title: string; href?: string; linkText?: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${CARD} flex flex-col gap-3 ${className ?? ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id={id} className={CARD_TITLE}>
          {title}
        </h2>
        {href ? (
          <Link href={href} className={CARD_LINK}>
            {linkText ?? "View all"}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/**
 * Days left in words, worded like the applications page. daysLeft counts up to the end of the
 * deadline day (23:59 Pakistan time), so on the deadline day itself it is 1: "1 day left".
 */
export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "Today";
  return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
}

/** Documents ring: the share is drawn, and the same numbers are written beside it. */
function DocumentsRing({ approved, required }: { approved: number; required: number }) {
  const percent = required > 0 ? Math.round((approved / required) * 100) : 0;
  return (
    <div
      role="img"
      aria-label={`${approved} of ${required} required documents approved`}
      className="grid size-24 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(var(--color-link) ${percent}%, var(--color-line) 0)` }}
    >
      <span aria-hidden="true" className="grid size-[4.5rem] place-items-center rounded-full bg-surface text-lg font-extrabold text-brand">
        {approved}/{required}
      </span>
    </div>
  );
}

export async function StudentHome({ user }: { user: SessionUser }) {
  const [data, applications] = await Promise.all([studentDashboard(user, now()), listApplications(user.id, now())]);
  // Same counting as the Applications page, so the two always agree.
  const counts = Object.fromEntries(summaryCounts(applications.map((application) => application.status)).map(({ label, value }) => [label, value]));
  const [nextSession, ...laterSessions] = data.sessions;
  return (
    <>
      <FirstVisitTour user={user} />
      <div className="mt-6 flex flex-col gap-5">
        <section aria-labelledby="next" className={`${CARD} flex flex-col gap-4`}>
          <h2 id="next" className={CARD_TITLE}>
            What&apos;s next for you
          </h2>
          {data.nextSteps.length === 0 ? (
            muted("You're on track. Keep an eye on your deadlines.")
          ) : (
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.nextSteps.map((step, index) => (
                <li key={step.href}>
                  <Link
                    href={step.href}
                    className={`group flex h-full min-h-11 items-start gap-3 rounded-[18px] border p-4 no-underline transition-colors hover:border-brand ${index === 0 ? "border-accent-line bg-accent-soft" : "border-line bg-canvas"}`}
                  >
                    <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                      {index + 1}
                    </span>
                    <span className="font-bold text-brand">
                      {step.label} <span aria-hidden="true" className="text-gold-ink">→</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="grid gap-5 lg:grid-cols-3">
          <DashCard id="applications" title="Applications" href="/command-center">
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                ["Tracked", applications.length],
                ["Submitted", counts.Submitted ?? 0],
                [counts.Offers === 1 ? "Offer" : "Offers", counts.Offers ?? 0],
              ].map(([label, value]) => (
                <div key={label} className="rounded-[14px] bg-canvas px-2 py-3">
                  <dt className="text-xs font-bold text-ink-muted">{label}</dt>
                  <dd className="text-2xl font-extrabold text-brand">{value}</dd>
                </div>
              ))}
            </dl>
            {applications.length === 0 ? muted("No applications yet. Shortlist universities to start.") : null}
          </DashCard>

          <DashCard id="documents" title="Documents" href="/documents" linkText="Open vault">
            <div className="flex items-center gap-4">
              <DocumentsRing approved={data.documents.approved} required={data.documents.required} />
              <p className="text-sm text-ink-muted">
                <span className="font-bold text-ink">
                  {data.documents.approved} of {data.documents.required}
                </span>{" "}
                required documents approved
              </p>
            </div>
          </DashCard>

          <DashCard id="sessions" title={nextSession ? "Next session" : "Sessions"} href="/mentorship" linkText={nextSession ? "All sessions" : "Book a session"}>
            {nextSession ? (
              <>
                <p className="text-sm font-bold text-gold-ink">{when(nextSession.startAt)}</p>
                <p className="font-bold text-brand">
                  {nextSession.name} with {nextSession.withName}
                </p>
                {laterSessions.length > 0 ? (
                  <ul className="flex flex-col gap-1 border-t border-line pt-2 text-sm text-ink-muted">
                    {laterSessions.map((session) => (
                      <li key={session.id}>
                        {when(session.startAt)} · {session.name}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              muted("No sessions booked.")
            )}
          </DashCard>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <DashCard id="deadlines" title="Deadlines" href="/command-center">
            {data.deadlines.length === 0 ? muted("No deadlines in the next 60 days.") : null}
            <ul className="flex flex-col divide-y divide-line">
              {data.deadlines.map((deadline) => (
                <li key={`${deadline.href}-${deadline.date}`} className="flex items-center justify-between gap-3 py-1">
                  <Link href={deadline.href} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-2 hover:underline">
                    {deadline.label}
                  </Link>
                  <StatusPill tone={deadline.daysLeft <= 7 ? "danger" : "neutral"}>{daysLeftLabel(deadline.daysLeft)}</StatusPill>
                </li>
              ))}
            </ul>
          </DashCard>

          <DashCard id="scores" title="Test scores" href="/mock-tests" linkText="Practise">
            {data.scores.length === 0 ? muted("No scores yet. Try a mock test.") : null}
            {data.scores.length > 0 ? (
              <ul className="grid grid-cols-2 gap-2">
                {data.scores.map((score) => (
                  <li key={score.exam} className="rounded-[14px] bg-canvas p-3">
                    <p className="text-xs font-bold text-ink-muted">{score.exam}</p>
                    <p className="text-2xl font-extrabold text-brand">{score.score}</p>
                    <p className="text-xs text-ink-muted">{SCORE_SOURCE_LABELS[score.source as ScoreSource] ?? score.source}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-ink-muted">Mock scores are estimates, not official results.</p>
          </DashCard>
        </div>

        {data.internships.length > 0 ? (
          <DashCard id="internships" title="Internships" href="/internships">
            <ul className="flex flex-col divide-y divide-line">
              {data.internships.map((internship) => (
                <li key={internship.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <Link href={`/internships/enrolments/${internship.id}`} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-2 hover:underline">
                    {internship.title}
                  </Link>
                  <span className="flex items-center gap-2 text-sm text-ink-muted">
                    {internship.completion}% done
                    {internship.atRisk ? <StatusPill tone="danger">Falling behind</StatusPill> : null}
                  </span>
                </li>
              ))}
            </ul>
          </DashCard>
        ) : null}

        <section aria-labelledby="assistant" className={`${CARD} flex flex-col gap-3`}>
          <h2 id="assistant" className={CARD_TITLE}>
            Ask Archie
          </h2>
          <p id="assistant-hint" className="text-sm text-ink-muted">Questions about visas, costs, tests or applications</p>
          <AskAssistantForm />
        </section>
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
      <div className="mt-6 flex flex-col gap-5">
        {data.children.map((child) => (
          <section key={child.id} aria-label={child.name} className={`${CARD} flex flex-col gap-4`}>
            <h2 className={CARD_TITLE}>{child.name}</h2>
            <div className="grid gap-4 lg:grid-cols-3">
              <div>
                <h3 className="text-sm font-bold text-ink-muted">Applications</h3>
                <p className="mt-1 text-sm">
                  {child.applications.total} tracked · {child.applications.submitted} submitted · {child.applications.offers} offers
                </p>
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink-muted">Upcoming sessions</h3>
                {child.sessions.length === 0 ? muted("None booked.") : null}
                <ul className="mt-1 text-sm">
                  {child.sessions.map((session) => (
                    <li key={session.id}>
                      {when(session.startAt)} · {session.name} with {session.withName}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink-muted">Payments</h3>
                {child.payments.length === 0 ? muted("None yet.") : null}
                <ul className="mt-1 text-sm">
                  {child.payments.map((payment) => (
                    <li key={payment.id}>
                      {payment.paidAt} · {payment.label} · {formatMoney(payment.totalMinor, payment.currency)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}
        {muted("You see progress, sessions and payments. Your child's private chats, notes and documents stay private.")}
      </div>
    </>
  );
}

// ─── Greeting (dashboard header) ───────────────────────────────────────────

/** "Good morning" / "Good afternoon" / "Good evening" for an hour in Pakistan time. */
export function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export async function DashboardGreeting({ user, action }: { user: SessionUser; action?: ReactNode }) {
  const [profile, today] = [await getOwnProfile(user), now()];
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(today));
  const date = today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Karachi" });
  const firstName = profile.name.trim().split(/\s+/)[0] ?? "";
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-ink-muted">{date}</p>
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]">
          {greetingFor(hour)}
          {firstName ? `, ${firstName}` : ""}
        </h1>
      </div>
      {action}
    </header>
  );
}

// ─── Counsellor (Mentor-Dashboard) ─────────────────────────────────────────

const LIST_CAP = 20; // counsellorDashboard returns at most 20 of each list
const countText = (items: readonly unknown[]) => (items.length >= LIST_CAP ? `${LIST_CAP}+` : String(items.length));
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const DOCUMENT_TITLES = new Map(DEFAULT_DOCUMENT_TYPES.map((type) => [type.key, type.title]));

/** The catalogue title for a document type, e.g. "passport" → "Passport". */
export function documentTitle(typeKey: string): string {
  const title = DOCUMENT_TITLES.get(typeKey);
  if (title) return title;
  const words = typeKey.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Days left to a YYYY-MM-DD deadline, counted like the applications page: up to 23:59 Pakistan time. */
export function daysUntil(deadline: string, now: Date): number {
  return Math.ceil((Date.parse(`${deadline}T23:59:00+05:00`) - now.getTime()) / 86_400_000);
}

/** An enquiry's reply time, always in words. */
export function replyLabel(hoursLeft: number): { text: string; tone: "danger" | "warning" } {
  if (hoursLeft <= 0) return { text: "Reply overdue", tone: "danger" };
  return { text: `Reply within ${hoursLeft} h`, tone: hoursLeft <= 4 ? "danger" : "warning" };
}

const deadlineTone = (days: number) => (days <= 3 ? "danger" : days <= 7 ? "warning" : "neutral");

function Tile({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border border-line bg-surface p-4">
      <p className="text-sm font-semibold text-ink-muted">{label}</p>
      <p className="text-[1.75rem] leading-none font-extrabold text-brand">{value}</p>
      {note}
    </div>
  );
}

const ROW = "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-3 first:border-0 first:pt-0";

export async function CounsellorHome({ user }: { user: SessionUser }) {
  const today = now();
  const data = await counsellorDashboard(user, today);
  const soonest = data.leads[0];
  const inactive = data.students.filter((student) => student.inactive).length;
  return (
    <>
      <FirstVisitTour user={user} />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Sessions today" value={countText(data.today)} />
        <Tile
          label="Enquiries to answer"
          value={countText(data.leads)}
          note={soonest ? <StatusPill tone={replyLabel(soonest.hoursLeft).tone} className="self-start">{replyLabel(soonest.hoursLeft).text}</StatusPill> : null}
        />
        <Tile label="Documents to approve" value={countText(data.documentsToReview)} />
        <Tile label="Your students" value={String(data.students.length)} note={inactive > 0 ? <p className="text-sm text-ink-muted">{inactive} inactive for 30+ days</p> : null} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <DashCard id="today" title="Today's sessions" href="/mentor/bookings" linkText="All bookings">
          {data.today.length === 0 ? (
            muted("No sessions today.")
          ) : (
            <ul className="flex flex-col gap-3">
              {data.today.map((session) => (
                <li key={session.id} className={ROW}>
                  <span className="flex items-center gap-3">
                    <span className="min-w-14 font-extrabold text-brand">{timeOf(session.startAt)}</span>
                    <span>
                      <span className="block font-bold text-ink">{session.withName || "Student"}</span>
                      <span className="block text-sm text-ink-muted">{session.name}</span>
                    </span>
                  </span>
                  <Link href={`/mentor/bookings/${session.id}`} className={CARD_LINK}>
                    Open booking<span className="sr-only">: {session.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashCard>

        <DashCard id="leads" title="New enquiries" href="/mentor/leads">
          {data.leads.length === 0 ? (
            muted("No new enquiries assigned to you.")
          ) : (
            <ul className="flex flex-col gap-3">
              {data.leads.map((lead) => {
                const reply = replyLabel(lead.hoursLeft);
                return (
                  <li key={lead.id} className={ROW}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink">{lead.name}</span>
                      <StatusPill tone={reply.tone}>{reply.text}</StatusPill>
                    </span>
                    <Link href={`/mentor/leads/${lead.id}`} className={buttonClassName({ variant: "secondary" })}>
                      Reply<span className="sr-only"> to {lead.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </DashCard>

        <DashCard id="documents" title="Documents to approve">
          {data.documentsToReview.length === 0 ? (
            muted("Nothing waiting for you.")
          ) : (
            <ul className="flex flex-col gap-3">
              {data.documentsToReview.map((document) => (
                <li key={document.documentId} className={ROW}>
                  <span>
                    <span className="block font-bold text-ink">{documentTitle(document.typeKey)}</span>
                    <span className="block text-sm text-ink-muted">{document.studentName}</span>
                  </span>
                  <Link href={`/mentor/students/${document.studentId}`} className={CARD_LINK}>
                    Open<span className="sr-only">: {documentTitle(document.typeKey)} for {document.studentName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashCard>

        <DashCard id="deadlines" title="Student deadlines (next 14 days)">
          {data.deadlines.length === 0 ? (
            muted("No deadlines in the next 14 days.")
          ) : (
            <ul className="flex flex-col gap-3">
              {data.deadlines.map((deadline) => {
                const days = daysUntil(deadline.deadline, today);
                return (
                  <li key={deadline.applicationId} className={ROW}>
                    <Link href={`/mentor/applications/${deadline.applicationId}`} className="min-h-11 content-center font-semibold text-link underline-offset-2 hover:underline">
                      {deadline.studentName} · {deadline.universityName}
                    </Link>
                    <StatusPill tone={deadlineTone(days)}>{daysLeftLabel(days)}</StatusPill>
                  </li>
                );
              })}
            </ul>
          )}
        </DashCard>

        <DashCard id="students" title={`Your students (${data.students.length})`} href="/mentor/students" className="lg:col-span-2">
          {data.students.length === 0 ? (
            muted("Students appear here after their first session with you.")
          ) : (
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {data.students.map((student) => (
                <li key={student.id} className="flex min-h-11 flex-wrap items-center gap-2">
                  <Link href={`/mentor/students/${student.id}`} className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-2 hover:underline">
                    {student.name}
                  </Link>
                  {student.inactive ? <StatusPill tone="neutral">Inactive 30+ days</StatusPill> : null}
                </li>
              ))}
            </ul>
          )}
        </DashCard>
      </div>
    </>
  );
}

// ─── Admin / Super Admin ───────────────────────────────────────────────────

export type AdminTile = { label: string; value: number; href: string; warn: boolean };
export type AdminActivity = { id: string; at: string; actor: string; actorName?: string | null; action: string };
type AdminHomeData = { tiles: readonly AdminTile[]; superAdmin: { spend: { label: string; percent: number }[] } | null; activity: readonly AdminActivity[] | null };

const activityTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/** "Search users" (Admin-Dashboard): the only search that exists; it opens the Users page. */
/** Opens the assistant with the question already in its box (it isn't sent until the student presses Send). */
export function AskAssistantForm() {
  return (
    <form action="/ai-assistant" className="flex flex-wrap items-stretch gap-2">
      <input
        name="q"
        type="text"
        required
        maxLength={MAX_MESSAGE_CHARS}
        aria-labelledby="assistant"
        aria-describedby="assistant-hint"
        placeholder="e.g. How much money do I need for a UK visa?"
        className={`${inputClassName()} min-w-0 flex-1`}
      />
      <button type="submit" className={buttonClassName()}>
        Ask
      </button>
    </form>
  );
}

export function AdminUserSearch() {
  return (
    <form action="/admin/users" role="search" className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold text-brand sm:w-72 sm:flex-none">
        Search users
        <input name="q" type="search" placeholder="Name or email" className={inputClassName()} />
      </label>
      <button type="submit" className={buttonClassName({ variant: "secondary" })}>
        Search
      </button>
    </form>
  );
}

/** Tiles that count work someone has to do (not "Sessions today" or "Payments today"). */
export const WORK_WAITING_TILES: ReadonlySet<string> = new Set([
  "New enquiries",
  "Enquiries past 24 hours",
  "New service requests",
  "Documents to review",
  "Support questions open",
  "Partners to verify",
  "Programmes to review",
  "Questions to review",
]);

/** "Needs attention": every tile with work waiting, the overdue ones (warn) first. */
export function needsAttention(tiles: readonly AdminTile[]): AdminTile[] {
  const waiting = tiles.filter((tile) => tile.warn || (WORK_WAITING_TILES.has(tile.label) && tile.value > 0));
  return [...waiting.filter((tile) => tile.warn), ...waiting.filter((tile) => !tile.warn)];
}

/** The admin dashboard's content (Admin-Dashboard), from data already loaded. */
export function AdminHomeView({ tiles, superAdmin, activity }: AdminHomeData) {
  const attention = needsAttention(tiles);
  return (
    <div className="mt-6 flex flex-col gap-6">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <Link
              href={tile.href}
              className={`flex h-full min-h-11 flex-col gap-1 rounded-card border bg-surface p-4 no-underline hover:border-brand ${tile.warn ? "border-danger/60" : "border-line"}`}
            >
              <span className="text-sm font-semibold text-ink-muted">{tile.label}</span>
              <span className={`text-[1.75rem] leading-none font-extrabold ${tile.warn ? "text-danger" : "text-brand"}`}>{tile.value}</span>
              {tile.warn ? <span className="mt-auto text-xs font-bold text-danger">Needs action</span> : null}
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="attention" className={CARD}>
          <h2 id="attention" className={CARD_TITLE}>
            Needs attention
          </h2>
          {attention.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">Nothing needs attention right now.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-line">
              {attention.map((tile) => (
                <li key={tile.label} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{tile.label}</span>
                    <span className="block text-sm text-ink-muted">{tile.value} waiting</span>
                  </span>
                  <Link href={tile.href} className={buttonClassName({ variant: "secondary" })}>
                    Open<span className="sr-only"> {tile.label.toLowerCase()}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {activity ? (
          <section aria-labelledby="activity" className={CARD}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="activity" className={CARD_TITLE}>
                Recent activity
              </h2>
              <Link href="/admin/audit" className={CARD_LINK}>
                Audit log
              </Link>
            </div>
            {activity.length === 0 ? (
              <p className="mt-3 text-sm text-ink-muted">No activity yet.</p>
            ) : (
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {activity.map((entry) => (
                  <li key={entry.id} className="flex gap-3 py-2 text-sm">
                    <span className="w-28 shrink-0 text-ink-muted tabular-nums">{activityTime(entry.at)}</span>
                    <span className="min-w-0 break-words">
                      <span className="font-semibold">{auditActorLabel(entry.actor, entry.actorName)}</span> · {auditActionLabel(entry.action)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>

      {superAdmin ? (
        <section aria-labelledby="super" className={CARD}>
          <h2 id="super" className={CARD_TITLE}>
            Super Admin
          </h2>
          <p className="mt-2 text-sm">AI and service spending this month:</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {superAdmin.spend.map((provider) => (
              <li key={provider.label}>
                <StatusPill tone={provider.percent >= 80 ? "danger" : "neutral"}>
                  {provider.label} {provider.percent}%{provider.percent >= 80 ? " (80% or more)" : ""}
                </StatusPill>
              </li>
            ))}
          </ul>
          <ul className="mt-3 flex flex-wrap gap-x-4">
            {[
              ["/admin/spend", "Spending"],
              ["/admin/settings", "Settings and kill switch"],
              ["/admin/users", "Roles and access"],
              ["/admin/payments/catalog", "Prices and coupons"],
              ["/admin/audit", "Audit log"],
              ["/admin/reports", "Business reports"],
            ].map(([href, label]) => (
              <li key={href}>
                <Link href={href!} className={CARD_LINK}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-ink-muted">Do day-to-day work from an Admin account; keep this one for the changes only a Super Admin can make.</p>
        </section>
      ) : null}
    </div>
  );
}

export async function AdminHome({ user }: { user: SessionUser }) {
  const data = await adminDashboard(user, now());
  // Only for accounts that may read the audit log (the audit page checks the same permission).
  const activity = user.permissions.has("audit:read")
    ? (await listAudit({})).slice(0, 5).map((row) => ({ id: row.id, at: row.at, actor: row.actor, actorName: row.actorName, action: row.action }))
    : null;
  return (
    <>
      <FirstVisitTour user={user} />
      <AdminHomeView tiles={data.tiles} superAdmin={data.superAdmin} activity={activity} />
    </>
  );
}
