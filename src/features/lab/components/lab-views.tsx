import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { canManageLab, learningSpace, sessionRecord } from "../server/lab";
import { LabSessionModel } from "../server/lab.model";
import { ModuleForm, ModuleReader, RecordingForm, SessionButtons, SessionForm } from "./lab-forms";
import { LabRoom } from "./lab-room";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/**
 * LAB-01: the programme's learning space. Times are shown in Pakistan time
 * (stored in UTC); locked modules show only their title and opening time.
 * `sessionBase` is where session links go for this area.
 */
export async function LearningSpaceView({ user, programmeId, sessionBase }: { user: SessionUser; programmeId: string; sessionBase: string }) {
  const space = await learningSpace(user, programmeId, getServerDeps().clock.now());
  if (!space) notFound();
  const instructor = space.role === "instructor";
  return (
    <div className="mt-6 flex flex-col gap-10">
      {space.nextSession ? (
        <div className="rounded-card border border-brand/40 bg-brand-soft p-4">
          <p className="text-sm text-ink-muted">Next live session</p>
          <p className="font-semibold">{space.nextSession.title}</p>
          <p className="text-sm">{when(space.nextSession.startAt)} (Pakistan time)</p>
          <Link href={`${sessionBase}/${space.nextSession.id}`} className="mt-2 inline-block font-semibold text-brand-strong underline">
            Open the session
          </Link>
        </div>
      ) : null}
      <section aria-labelledby="timetable" className="flex flex-col gap-3">
        <h2 id="timetable" className="text-lg font-semibold">Live sessions</h2>
        {space.sessions.length === 0 ? <p className="text-ink-muted">No sessions scheduled yet.</p> : null}
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {space.sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <Link href={`${sessionBase}/${session.id}`} className="font-semibold underline">{session.title}</Link>
                <span className="block text-sm text-ink-muted">{when(session.startAt)} to {when(session.endAt)} · {session.status}</span>
              </span>
              {instructor ? <SessionButtons sessionId={session.id} status={session.status} /> : null}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="modules" className="flex flex-col gap-3">
        <h2 id="modules" className="text-lg font-semibold">Modules</h2>
        {space.weeks.length === 0 ? <p className="text-ink-muted">No modules yet.</p> : null}
        {space.weeks.map((week) => {
          const open = week.modules.filter((module) => module.unlocked).length;
          return (
            <div key={week.week} className="rounded-card border border-line bg-surface p-4">
              <p className="font-semibold">Week {week.week} <span className="text-sm font-normal text-ink-muted">· {open} of {week.modules.length} open</span></p>
              <ul className="mt-2 flex flex-col gap-2">
                {week.modules.map((module) => (
                  <li key={module.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{module.title} <span className="text-ink-muted">· {module.kind}</span></span>
                    {module.unlocked ? <ModuleReader moduleId={module.id} /> : <span className="text-ink-muted">Opens {when(module.unlockAt)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
      {instructor ? (
        <>
          <section aria-labelledby="new-session" className="flex flex-col gap-3">
            <h2 id="new-session" className="text-lg font-semibold">Schedule a live session</h2>
            <SessionForm programmeId={programmeId} />
          </section>
          <section aria-labelledby="new-module" className="flex flex-col gap-3">
            <h2 id="new-module" className="text-lg font-semibold">Add a module</h2>
            <ModuleForm programmeId={programmeId} />
          </section>
        </>
      ) : null}
    </div>
  );
}

/** A live room, or the read-only record once it has ended (LAB-07). */
export async function SessionView({ user, sessionId }: { user: SessionUser; sessionId: string }) {
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const session = await LabSessionModel.findById(sessionId, { status: 1, programmeId: 1 }).lean();
  if (!session) notFound();
  if (session.status !== "ended") return <LabRoom sessionId={sessionId} />;
  const record = await sessionRecord(user, sessionId);
  if (!record) notFound();
  const instructor = await canManageLab(user, session.programmeId);
  return (
    <div className="mt-6 flex flex-col gap-8">
      <p className="text-sm text-ink-muted">This session has ended. Its record can&apos;t be changed.</p>
      {record.recordingUrl ? <p><a href={record.recordingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-strong underline">Watch the recording</a></p> : instructor ? <RecordingForm sessionId={sessionId} /> : null}
      <section aria-labelledby="final" className="flex flex-col gap-2">
        <h2 id="final" className="text-lg font-semibold">Final code ({record.language})</h2>
        <pre className="overflow-x-auto rounded-lg border border-line bg-surface p-3 text-sm">{record.finalCode}</pre>
      </section>
      {record.attendance.length > 0 ? (
        <section aria-labelledby="attendance" className="flex flex-col gap-2">
          <h2 id="attendance" className="text-lg font-semibold">Attendance (minutes present)</h2>
          <ul className="text-sm">{record.attendance.map((row) => <li key={row.name}>{row.name}: {row.minutes}</li>)}</ul>
        </section>
      ) : null}
      {record.timeline.length > 0 ? (
        <section aria-labelledby="timeline" className="flex flex-col gap-2">
          <h2 id="timeline" className="text-lg font-semibold">Who wrote what</h2>
          <ol className="max-h-64 overflow-y-auto text-sm">{record.timeline.map((entry) => <li key={`${entry.version}`}>v{entry.version} · {entry.name} · {when(entry.at)}</li>)}</ol>
        </section>
      ) : null}
      {record.polls.length > 0 ? (
        <section aria-labelledby="polls" className="flex flex-col gap-2">
          <h2 id="polls" className="text-lg font-semibold">Questions</h2>
          {record.polls.map((poll) => (
            <div key={poll.question} className="text-sm"><p className="font-semibold">{poll.question}</p><ul>{poll.answers.map((answer) => <li key={answer.name}>{answer.name}: {answer.answer}</li>)}</ul></div>
          ))}
        </section>
      ) : null}
      <section aria-labelledby="chat-record" className="flex flex-col gap-2">
        <h2 id="chat-record" className="text-lg font-semibold">Chat</h2>
        {record.chat.length === 0 ? <p className="text-sm text-ink-muted">No messages.</p> : null}
        <ol className="max-h-64 overflow-y-auto text-sm">{record.chat.map((entry) => <li key={`${entry.at}-${entry.name}`}><span className="font-semibold">{entry.name}:</span> {entry.text}</li>)}</ol>
      </section>
    </div>
  );
}

export function NoLab() {
  return <EmptyState title="Not available" description="This learning space isn't open to you." />;
}
