import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { canActForOrg, isManager } from "@/features/internships/server/access";
import { CheckInModel, EnrolmentModel, PartnerOrgModel, type ProgrammeRecord, ProgrammeModel } from "@/features/internships/server/internship.model";
import { containsContactDetails } from "@/features/internships/server/messages";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";

import { LAB_LANGUAGES, MAX_CHAT_LENGTH, MAX_CODE_LENGTH, MAX_TIMELINE, MODULE_KINDS, ROOM_TOKEN_TTL_MS } from "../constants";
import { applyRoomOp, attendanceFrom, canEdit, initialRoomState, removeParticipant, type RoomState } from "../room-protocol";
import { LabModuleModel, type LabModuleRecord, LabPracticeModel, LabPresenceModel, LabSessionModel, type LabSessionRecord } from "./lab.model";

type Env = ServerDeps["env"];

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

const LIVE_ENROLMENT = ["enrolled", "active"] as ("enrolled" | "active")[];

/** Instructors: the programme's partner organisation and programme managers. Interns: live enrolments. */
async function roleIn(user: SessionUser, programme: Pick<ProgrammeRecord, "_id" | "orgId">): Promise<"instructor" | "intern" | null> {
  if (await canActForOrg(user, programme.orgId)) return "instructor";
  if (await EnrolmentModel.exists({ programmeId: programme._id, studentId: user.id, status: op({ $in: LIVE_ENROLMENT }) })) return "intern";
  return null;
}

async function programmeOrFail(programmeId: string): Promise<ProgrammeRecord> {
  const programme = await ProgrammeModel.findById(programmeId).lean<ProgrammeRecord>();
  if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
  return programme;
}

async function instructorOnly(user: SessionUser, programmeId: string): Promise<ProgrammeRecord> {
  const programme = await programmeOrFail(programmeId);
  if ((await roleIn(user, programme)) !== "instructor") throw new AppError("NOT_FOUND", "Programme not found.");
  return programme;
}

// ─── Learning space (LAB-01) ───────────────────────────────────────────────

const httpsUrl = z.string().trim().max(500).url().refine((value) => value.startsWith("https://"), "Use an https:// address");

export const moduleInput = z.object({
  moduleId: z.uuid().optional(),
  programmeId: z.uuid(),
  week: z.number().int().min(1).max(26),
  order: z.number().int().min(0).max(100).default(0),
  title: z.string().trim().min(2).max(200),
  kind: z.enum(MODULE_KINDS),
  body: z.string().trim().max(50_000).default(""),
  videoUrl: httpsUrl.nullable().default(null),
  unlockAt: z.iso.datetime(),
});

export const saveModuleDefinition = {
  name: "lab.module-save",
  access: { kind: "authenticated" },
  input: moduleInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await instructorOnly(user, input.programmeId);
    const now = ctx.deps.clock.now();
    const { moduleId, ...fields } = input;
    const values = { ...fields, unlockAt: new Date(input.unlockAt), updatedAt: now };
    if (moduleId) {
      const updated = await LabModuleModel.updateOne({ _id: moduleId, programmeId: input.programmeId }, { $set: values });
      if (updated.matchedCount === 0) throw new AppError("NOT_FOUND", "Module not found.");
      return { moduleId };
    }
    const [created] = await LabModuleModel.create([{ ...values, createdBy: user.id, createdAt: now }]);
    if (!created) throw new Error("Module not saved");
    return { moduleId: created._id };
  },
} satisfies GuardDefinition<typeof moduleInput, { moduleId: string }>;

const moduleIdInput = z.object({ moduleId: z.uuid() });

/** LAB-01 acceptance: a locked module can't be fetched before its unlock time, whatever the client does. */
export const getModuleDefinition = {
  name: "lab.module-get",
  access: { kind: "authenticated" },
  input: moduleIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const found = await LabModuleModel.findById(input.moduleId).lean<LabModuleRecord>();
    if (!found) throw new AppError("NOT_FOUND", "Module not found.");
    const role = await roleIn(user, await programmeOrFail(found.programmeId));
    if (!role) throw new AppError("NOT_FOUND", "Module not found.");
    if (role === "intern" && found.unlockAt.getTime() > ctx.deps.clock.now().getTime()) throw new AppError("NOT_FOUND", "This module isn't open yet.");
    return { id: found._id, title: found.title, kind: found.kind, week: found.week, body: found.body, videoUrl: found.videoUrl };
  },
} satisfies GuardDefinition<typeof moduleIdInput, { id: string; title: string; kind: string; week: number; body: string; videoUrl: string | null }>;

export type LearningSpace = {
  programme: { id: string; title: string };
  role: "instructor" | "intern";
  weeks: { week: number; modules: { id: string; title: string; kind: string; unlocked: boolean; unlockAt: string }[] }[];
  sessions: { id: string; title: string; startAt: string; endAt: string; status: string; meetingUrl: string | null }[];
  nextSession: { id: string; title: string; startAt: string } | null;
};

/** The programme home: timetable (shown in the viewer's time zone by the page) and modules. */
export async function learningSpace(user: SessionUser, programmeId: string, now: Date): Promise<LearningSpace | null> {
  if (!z.uuid().safeParse(programmeId).success) return null;
  const programme = await ProgrammeModel.findById(programmeId).lean<ProgrammeRecord>();
  if (!programme) return null;
  const role = await roleIn(user, programme);
  if (!role) return null;
  const [modules, sessions] = await Promise.all([
    LabModuleModel.find({ programmeId }, { body: 0 }).sort({ week: 1, order: 1, unlockAt: 1 }).lean<LabModuleRecord[]>(),
    LabSessionModel.find({ programmeId }, { title: 1, startAt: 1, endAt: 1, status: 1, meetingUrl: 1 }).sort({ startAt: 1 }).lean<LabSessionRecord[]>(),
  ]);
  const weeks = [...new Set(modules.map((module) => module.week))].map((week) => ({
    week,
    modules: modules.filter((module) => module.week === week).map((module) => ({ id: module._id, title: module.title, kind: module.kind, unlocked: role === "instructor" || module.unlockAt.getTime() <= now.getTime(), unlockAt: module.unlockAt.toISOString() })),
  }));
  const next = sessions.find((session) => session.status !== "ended" && session.endAt.getTime() > now.getTime());
  return {
    programme: { id: programme._id, title: programme.title },
    role,
    weeks,
    sessions: sessions.map((session) => ({ id: session._id, title: session.title, startAt: session.startAt.toISOString(), endAt: session.endAt.toISOString(), status: session.status, meetingUrl: session.meetingUrl })),
    nextSession: next ? { id: next._id, title: next.title, startAt: next.startAt.toISOString() } : null,
  };
}

// ─── Sessions ──────────────────────────────────────────────────────────────

export const sessionInput = z
  .object({
    sessionId: z.uuid().optional(),
    programmeId: z.uuid(),
    title: z.string().trim().min(2).max(200),
    startAt: z.iso.datetime(),
    endAt: z.iso.datetime(),
    language: z.enum(LAB_LANGUAGES),
    starterCode: z.string().max(MAX_CODE_LENGTH).default(""),
    checkpoints: z.array(z.object({ title: z.string().trim().min(1).max(100), code: z.string().max(MAX_CODE_LENGTH) })).max(20).default([]),
    meetingUrl: httpsUrl.nullable().default(null),
  })
  .refine((value) => new Date(value.endAt).getTime() > new Date(value.startAt).getTime(), { message: "The session must end after it starts", path: ["endAt"] })
  .refine((value) => new Date(value.endAt).getTime() - new Date(value.startAt).getTime() <= 6 * 60 * MINUTE_MS, { message: "Sessions are up to 6 hours", path: ["endAt"] });

export const saveSessionDefinition = {
  name: "lab.session-save",
  access: { kind: "authenticated" },
  input: sessionInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await instructorOnly(user, input.programmeId);
    const now = ctx.deps.clock.now();
    const { sessionId, ...fields } = input;
    const values = { ...fields, startAt: new Date(input.startAt), endAt: new Date(input.endAt), updatedAt: now };
    if (sessionId) {
      const updated = await LabSessionModel.updateOne({ _id: sessionId, programmeId: input.programmeId, status: "scheduled" }, { $set: { ...values, state: initialRoomState(input.starterCode) } });
      if (updated.matchedCount === 0) throw new AppError("INVALID_STATE", "Only a session that hasn't started can be changed.");
      return { sessionId };
    }
    const [created] = await LabSessionModel.create([
      { ...values, recordingUrl: null, status: "scheduled", state: initialRoomState(input.starterCode), timeline: [], chat: [], polls: [], chatMuted: false, locked: false, removed: [], attendanceRecorded: false, createdBy: user.id, createdAt: now, endedAt: null },
    ]);
    if (!created) throw new Error("Session not saved");
    return { sessionId: created._id };
  },
} satisfies GuardDefinition<typeof sessionInput, { sessionId: string }>;

async function sessionOrFail(sessionId: string): Promise<LabSessionRecord> {
  const session = await LabSessionModel.findById(sessionId).lean<LabSessionRecord>();
  if (!session) throw new AppError("NOT_FOUND", "Session not found.");
  return session;
}

const sessionIdInput = z.object({ sessionId: z.uuid() });

export const startSessionDefinition = {
  name: "lab.session-start",
  access: { kind: "authenticated" },
  input: sessionIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const session = await sessionOrFail(input.sessionId);
    await instructorOnly(user, session.programmeId);
    const updated = await LabSessionModel.updateOne({ _id: session._id, status: "scheduled" }, { $set: { status: "live", updatedAt: ctx.deps.clock.now() } });
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "This session isn't waiting to start.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof sessionIdInput, { ok: true }>;

/**
 * LAB-06/07: ends a session: the record is frozen, and attendance from presence
 * becomes a VINT check-in (present at or above the threshold), so it feeds
 * completion (VINT-06). Safe to call twice.
 */
export async function finishSession(sessionId: string, by: string, now: Date): Promise<void> {
  await LabSessionModel.updateOne({ _id: sessionId, status: op({ $in: ["scheduled", "live"] as ("scheduled" | "live")[] }) }, { $set: { status: "ended", endedAt: now, updatedAt: now } });
  const claimed = await LabSessionModel.findOneAndUpdate({ _id: sessionId, status: "ended", attendanceRecorded: false }, { $set: { attendanceRecorded: true } }, { returnDocument: "after" }).lean<LabSessionRecord>();
  if (!claimed) return;
  const threshold = await getSetting("lab.attendancePercent");
  const sessionMinutes = Math.max(1, Math.round((claimed.endAt.getTime() - claimed.startAt.getTime()) / MINUTE_MS));
  const interns = (await EnrolmentModel.find({ programmeId: claimed.programmeId, status: op({ $in: LIVE_ENROLMENT }) }, { studentId: 1 }).lean()).map((row) => row.studentId);
  const presence = await LabPresenceModel.find({ sessionId }).lean();
  const present: string[] = [];
  const absent: string[] = [];
  for (const intern of interns) {
    const minutes = presence.find((row) => row.userId === intern)?.minutes.length ?? 0;
    (attendanceFrom(minutes, sessionMinutes, threshold).present ? present : absent).push(intern);
  }
  await CheckInModel.create([{ programmeId: claimed.programmeId, title: `Live session: ${claimed.title}`, at: claimed.startAt, present, absent, recordedBy: by, createdAt: now }]);
}

export const endSessionDefinition = {
  name: "lab.session-end",
  access: { kind: "authenticated" },
  input: sessionIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const session = await sessionOrFail(input.sessionId);
    await instructorOnly(user, session.programmeId);
    await finishSession(session._id, user.id, ctx.deps.clock.now());
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof sessionIdInput, { ok: true }>;

/** Job: sessions 30 minutes past their end close on their own. */
export async function closeFinishedSessions(now: Date): Promise<number> {
  const due = await LabSessionModel.find({ status: op({ $in: ["scheduled", "live"] as ("scheduled" | "live")[] }), endAt: op({ $lte: new Date(now.getTime() - 30 * MINUTE_MS) }) }, { _id: 1 }).limit(200).lean();
  for (const session of due) await finishSession(session._id, "system", now);
  return due.length;
}

// ─── Room tokens (LAB-02) ──────────────────────────────────────────────────

const TOKEN_PURPOSE = "lab-room:v1:";

function sign(payload: string, env: Env): string {
  return createHmac("sha256", appSecretFor(env)).update(`${TOKEN_PURPOSE}${payload}`).digest("base64url");
}

export function issueRoomToken(sessionId: string, userId: string, now: Date, env: Env): { token: string; expiresAt: Date } {
  const expiresAt = new Date(now.getTime() + ROOM_TOKEN_TTL_MS);
  const payload = `${sessionId}.${userId}.${expiresAt.getTime()}`;
  return { token: `${Buffer.from(payload).toString("base64url")}.${sign(payload, env)}`, expiresAt };
}

/** Bound to one user and one room, signed, 1-hour lifetime; a removed participant's token stops working. */
export function verifyRoomToken(token: string, sessionId: string, userId: string, now: Date, env: Env): boolean {
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra !== undefined) return false;
  const payload = Buffer.from(encoded, "base64url").toString();
  const expected = Buffer.from(sign(payload, env));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  const [sid, uid, exp] = payload.split(".");
  return sid === sessionId && uid === userId && Number(exp) > now.getTime();
}

export const joinSessionDefinition = {
  name: "lab.session-join",
  access: { kind: "authenticated" },
  input: sessionIdInput,
  rateLimit: { limit: 60, windowMs: 60 * MINUTE_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const session = await sessionOrFail(input.sessionId);
    const role = await roleIn(user, await programmeOrFail(session.programmeId));
    if (!role) throw new AppError("NOT_FOUND", "Session not found.");
    if (session.status === "ended") throw new AppError("INVALID_STATE", "This session has ended.");
    if (role === "intern") {
      if (session.removed.includes(user.id)) throw new AppError("FORBIDDEN", "You were removed from this session.");
      if (session.status !== "live") throw new AppError("INVALID_STATE", "The instructor hasn't started the session yet.");
      if (session.locked && !(await LabPresenceModel.exists({ _id: `${session._id}:${user.id}` }))) throw new AppError("FORBIDDEN", "The instructor has locked this session.");
    }
    const { token, expiresAt } = issueRoomToken(session._id, user.id, ctx.deps.clock.now(), ctx.deps.env);
    return { token, expiresAt: expiresAt.toISOString(), role };
  },
} satisfies GuardDefinition<typeof sessionIdInput, { token: string; expiresAt: string; role: "instructor" | "intern" }>;

/** Every room call: a valid token for this user and room, and not removed. */
async function inRoom(user: SessionUser, sessionId: string, token: string, env: Env, now: Date): Promise<{ session: LabSessionRecord; instructor: boolean }> {
  const session = await sessionOrFail(sessionId);
  if (!verifyRoomToken(token, sessionId, user.id, now, env) || session.removed.includes(user.id)) throw new AppError("UNAUTHENTICATED", "Your room pass has expired or was withdrawn. Rejoin the session.");
  const role = await roleIn(user, await programmeOrFail(session.programmeId));
  if (!role) throw new AppError("NOT_FOUND", "Session not found.");
  return { session, instructor: role === "instructor" };
}

function assertLive(session: LabSessionRecord): void {
  if (session.status !== "live") throw new AppError("INVALID_STATE", session.status === "ended" ? "This session has ended; its record is read-only." : "The session hasn't started.");
}

// ─── The room ──────────────────────────────────────────────────────────────

const roomInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500) });

export type RoomView = {
  status: string;
  title: string;
  language: string;
  meetingUrl: string | null;
  me: { id: string; instructor: boolean; canEdit: boolean };
  state: RoomState;
  people: { id: string; name: string; instructor: boolean }[];
  chat: { id: string; name: string; text: string; at: string }[];
  chatMuted: boolean;
  locked: boolean;
  polls: { id: string; question: string; options: string[]; open: boolean; myAnswer: string | null; answers: number }[];
  practice: { mine: string | null; spotlight: { userId: string; name: string; code: string } | null; copies: { userId: string; name: string }[] };
  checkpoints: { title: string; code: string }[];
};

/** Poll every second or two: records presence (LAB-06) and returns what this person may see. */
export const roomDefinition = {
  name: "lab.room",
  access: { kind: "authenticated" },
  input: roomInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, now);
    if (session.status === "live") {
      const minute = Math.floor((now.getTime() - session.startAt.getTime()) / MINUTE_MS);
      if (minute >= 0 && now.getTime() <= session.endAt.getTime()) await LabPresenceModel.updateOne({ _id: `${session._id}:${user.id}` }, { $setOnInsert: { sessionId: session._id, userId: user.id }, $addToSet: { minutes: minute } }, { upsert: true });
    }
    const recent = await LabPresenceModel.find({ sessionId: session._id }, { userId: 1, minutes: 1 }).lean();
    const currentMinute = Math.floor((now.getTime() - session.startAt.getTime()) / MINUTE_MS);
    const presentIds = recent.filter((row) => row.minutes.some((minute) => minute >= currentMinute - 1)).map((row) => row.userId);
    const nameIds = [...new Set([...presentIds, ...session.chat.map((entry) => entry.userId), ...(session.state.spotlight ? [session.state.spotlight] : [])])];
    const users = await UserModel.find({ _id: op({ $in: nameIds }) }, { name: 1, role: 1 }).lean();
    const name = (id: string) => users.find((candidate) => candidate._id === id)?.name ?? "Someone";
    const programme = await programmeOrFail(session.programmeId);
    // Instructors: the partner organisation's members and Admins (the same rule as roleIn).
    const org = await PartnerOrgModel.findById(programme.orgId, { memberIds: 1 }).lean();
    const instructorIds = new Set(presentIds.filter((id) => org?.memberIds.includes(id) || ["admin", "super_admin"].includes(users.find((candidate) => candidate._id === id)?.role ?? "")));
    let mine: string | null = null;
    let copies: RoomView["practice"]["copies"] = [];
    let spotlight: RoomView["practice"]["spotlight"] = null;
    if (session.state.mode === "practice") {
      if (!instructor) {
        // LAB-04: the private copy starts as the shared code the first time.
        const copy = await LabPracticeModel.findOneAndUpdate({ _id: `${session._id}:${user.id}` }, { $setOnInsert: { sessionId: session._id, userId: user.id, code: session.state.code, updatedAt: now } }, { upsert: true, returnDocument: "after" }).lean();
        mine = copy?.code ?? session.state.code;
      } else {
        copies = (await LabPracticeModel.find({ sessionId: session._id }, { userId: 1 }).lean()).map((copy) => ({ userId: copy.userId, name: "" }));
        const names = await UserModel.find({ _id: op({ $in: copies.map((copy) => copy.userId) }) }, { name: 1 }).lean();
        copies = copies.map((copy) => ({ ...copy, name: names.find((candidate) => candidate._id === copy.userId)?.name ?? "Student" }));
      }
      if (session.state.spotlight) {
        const shown = await LabPracticeModel.findById(`${session._id}:${session.state.spotlight}`).lean();
        if (shown) spotlight = { userId: shown.userId, name: name(shown.userId), code: shown.code };
      }
    }
    const view: RoomView = {
      status: session.status,
      title: session.title,
      language: session.language,
      meetingUrl: session.meetingUrl,
      me: { id: user.id, instructor, canEdit: session.status === "live" && canEdit(session.state, user.id, instructor) },
      state: session.state,
      people: presentIds.map((id) => ({ id, name: name(id), instructor: instructorIds.has(id) || (id === user.id && instructor) })),
      chat: session.chat.slice(-100).map((entry) => ({ id: entry.id, name: name(entry.userId), text: entry.text, at: entry.at.toISOString() })),
      chatMuted: session.chatMuted,
      locked: session.locked,
      polls: session.polls.map((poll) => ({ id: poll.id, question: poll.question, options: poll.options, open: poll.open, myAnswer: poll.answers.find((answer) => answer.userId === user.id)?.answer ?? null, answers: poll.answers.length })),
      practice: { mine, spotlight, copies },
      checkpoints: instructor ? session.checkpoints : [],
    };
    return view;
  },
} satisfies GuardDefinition<typeof roomInput, RoomView>;

const opInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), op: z.unknown() });

/**
 * LAB-03: every change goes through the room rules on the server. A refused
 * change returns 403 with the server's state, so the sender's screen reverts
 * and nobody else ever sees it. Writes are conditional on the version read,
 * so two changes at once can't overwrite each other.
 */
export const roomOpDefinition = {
  name: "lab.room-op",
  access: { kind: "authenticated" },
  input: opInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, now);
      assertLive(session);
      const raw = input.op as { t?: unknown };
      if (raw?.t === "output") {
        // LAB-05: at most one shared run every few seconds per person.
        const seconds = await getSetting("lab.runIntervalSeconds");
        if (!(await hitRateLimit("lab.run", user.id, { limit: 1, windowMs: seconds * 1000 }, ctx.deps.clock)).allowed) throw new AppError("RATE_LIMITED", `Wait ${seconds} seconds between runs.`);
      }
      const result = applyRoomOp(session.state, input.op, user.id, instructor);
      if (!result.accepted) throw new AppError("FORBIDDEN", result.reason ?? "That change isn't allowed.");
      const update: Record<string, unknown> = { $set: { state: result.state, updatedAt: now } };
      if (raw?.t === "code") update.$push = { timeline: { $each: [{ userId: user.id, version: result.state.version, at: now }], $slice: -MAX_TIMELINE } };
      const written = await LabSessionModel.updateOne({ _id: session._id, status: "live", "state.version": session.state.version, updatedAt: session.updatedAt }, update);
      if (written.modifiedCount === 1) return { state: result.state };
    }
    throw new AppError("INVALID_STATE", "The room changed at the same moment. Try again.");
  },
} satisfies GuardDefinition<typeof opInput, { state: RoomState }>;

const practiceInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), code: z.string().max(MAX_CODE_LENGTH) });

/** LAB-04: a student saves only their own practice copy. */
export const savePracticeDefinition = {
  name: "lab.practice-save",
  access: { kind: "authenticated" },
  input: practiceInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, now);
    assertLive(session);
    if (instructor || session.state.mode !== "practice") throw new AppError("INVALID_STATE", "Practice mode isn't on.");
    await LabPracticeModel.updateOne({ _id: `${session._id}:${user.id}` }, { $set: { code: input.code, updatedAt: now }, $setOnInsert: { sessionId: session._id, userId: user.id } }, { upsert: true });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof practiceInput, { ok: true }>;

const practiceGetInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), userId: z.string().min(1).max(64) });

/** LAB-04 acceptance: a student can load only their own copy; instructors any. */
export const getPracticeDefinition = {
  name: "lab.practice-get",
  access: { kind: "authenticated" },
  input: practiceGetInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, ctx.deps.clock.now());
    if (!instructor && input.userId !== user.id) throw new AppError("NOT_FOUND", "Copy not found.");
    const copy = await LabPracticeModel.findById(`${session._id}:${input.userId}`).lean();
    if (!copy) throw new AppError("NOT_FOUND", "Copy not found.");
    return { code: copy.code };
  },
} satisfies GuardDefinition<typeof practiceGetInput, { code: string }>;

// ─── Chat, polls, moderation (LAB-07, LAB-09) ──────────────────────────────

const chatInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) });

export const chatDefinition = {
  name: "lab.chat",
  access: { kind: "authenticated" },
  input: chatInput,
  rateLimit: { limit: 120, windowMs: 60 * MINUTE_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, now);
    assertLive(session);
    if (session.chatMuted && !instructor) throw new AppError("FORBIDDEN", "The instructor has paused the chat.");
    // VINT-11: no personal contact details in a room that may have under-18s.
    if (containsContactDetails(input.text)) throw new AppError("BUSINESS_RULE_VIOLATION", "Phone numbers and email addresses can't be shared in the class chat.", [{ field: "text", code: "contact_details", message: "Remove phone numbers and emails." }]);
    await LabSessionModel.updateOne({ _id: session._id, status: "live" }, { $push: { chat: { $each: [{ id: randomUUID(), userId: user.id, text: input.text, at: now }], $slice: -2000 } } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof chatInput, { ok: true }>;

const pollInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), question: z.string().trim().min(3).max(300), options: z.array(z.string().trim().min(1).max(100)).max(6).default([]) });

/** No options = a "type your answer" prompt. */
export const createPollDefinition = {
  name: "lab.poll-create",
  access: { kind: "authenticated" },
  input: pollInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, ctx.deps.clock.now());
    assertLive(session);
    if (!instructor) throw new AppError("FORBIDDEN", "Only the instructor asks questions.");
    const id = randomUUID();
    await LabSessionModel.updateOne({ _id: session._id }, { $set: { "polls.$[open].open": false } }, { arrayFilters: [{ "open.open": true }] });
    await LabSessionModel.updateOne({ _id: session._id }, { $push: { polls: { id, question: input.question, options: input.options, answers: [], open: true } } });
    return { pollId: id };
  },
} satisfies GuardDefinition<typeof pollInput, { pollId: string }>;

const answerInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), pollId: z.uuid(), answer: z.string().trim().min(1).max(500) });

export const answerPollDefinition = {
  name: "lab.poll-answer",
  access: { kind: "authenticated" },
  input: answerInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const { session } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, now);
    assertLive(session);
    const poll = session.polls.find((candidate) => candidate.id === input.pollId && candidate.open);
    if (!poll) throw new AppError("NOT_FOUND", "That question is closed.");
    if (poll.options.length > 0 && !poll.options.includes(input.answer)) throw new AppError("VALIDATION_FAILED", "Pick one of the answers.", [{ field: "answer", code: "invalid_value", message: "Pick one of the answers." }]);
    const updated = await LabSessionModel.updateOne(
      { _id: session._id, polls: { $elemMatch: { id: input.pollId, open: true, "answers.userId": op({ $ne: user.id }) } } },
      { $push: { "polls.$.answers": { userId: user.id, answer: input.answer, at: now } } },
    );
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "You've already answered.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof answerInput, { ok: true }>;

const moderateInput = z.object({ sessionId: z.uuid(), token: z.string().min(10).max(500), action: z.enum(["mute_chat", "unmute_chat", "lock", "unlock", "remove"]), userId: z.string().min(1).max(64).optional() });

/** LAB-09: mute the chat, lock the room, remove someone (their pass stops working at once). All logged. */
export const moderateDefinition = {
  name: "lab.moderate",
  access: { kind: "authenticated" },
  input: moderateInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const { session, instructor } = await inRoom(user, input.sessionId, input.token, ctx.deps.env, ctx.deps.clock.now());
    assertLive(session);
    if (!instructor) throw new AppError("FORBIDDEN", "Only the instructor moderates the room.");
    const set: Record<string, unknown> = {};
    if (input.action === "mute_chat" || input.action === "unmute_chat") set.chatMuted = input.action === "mute_chat";
    if (input.action === "lock" || input.action === "unlock") set.locked = input.action === "lock";
    if (input.action === "remove") {
      if (!input.userId || input.userId === user.id) throw new AppError("VALIDATION_FAILED", "Choose who to remove.");
      set.state = removeParticipant(session.state, input.userId);
      await LabSessionModel.updateOne({ _id: session._id }, { $addToSet: { removed: input.userId } });
    }
    await LabSessionModel.updateOne({ _id: session._id }, { $set: { ...set, updatedAt: ctx.deps.clock.now() } });
    await recordAudit({ actor: actorOf(user), action: `lab.${input.action}`, targetType: "labSession", targetId: session._id, meta: ctx.meta, after: input.userId ? { userId: input.userId } : undefined });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof moderateInput, { ok: true }>;

const recordingInput = z.object({ sessionId: z.uuid(), recordingUrl: httpsUrl });

/** LAB-07: attach the recording link (e.g. Zoom cloud recording) after the session. */
export const setRecordingDefinition = {
  name: "lab.recording",
  access: { kind: "authenticated" },
  input: recordingInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const session = await sessionOrFail(input.sessionId);
    await instructorOnly(user, session.programmeId);
    await LabSessionModel.updateOne({ _id: session._id }, { $set: { recordingUrl: input.recordingUrl } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof recordingInput, { ok: true }>;

export type SessionRecordView = { title: string; endedAt: string | null; finalCode: string; language: string; recordingUrl: string | null; timeline: { name: string; version: number; at: string }[]; chat: { name: string; text: string; at: string }[]; polls: { question: string; answers: { name: string; answer: string }[] }[]; attendance: { name: string; minutes: number }[] };

/** LAB-07: the read-only record after a session; interns see the code, chat and recording only. */
export async function sessionRecord(user: SessionUser, sessionId: string): Promise<SessionRecordView | null> {
  if (!z.uuid().safeParse(sessionId).success) return null;
  const session = await LabSessionModel.findById(sessionId).lean<LabSessionRecord>();
  if (!session || session.status !== "ended") return null;
  const role = await roleIn(user, await programmeOrFail(session.programmeId));
  if (!role) return null;
  const presence = role === "instructor" ? await LabPresenceModel.find({ sessionId }).lean() : [];
  const ids = [...new Set([...session.timeline.map((entry) => entry.userId), ...session.chat.map((entry) => entry.userId), ...session.polls.flatMap((poll) => poll.answers.map((answer) => answer.userId)), ...presence.map((row) => row.userId)])];
  const users = await UserModel.find({ _id: op({ $in: ids }) }, { name: 1 }).lean();
  const name = (id: string) => users.find((candidate) => candidate._id === id)?.name ?? "Someone";
  return {
    title: session.title,
    endedAt: session.endedAt?.toISOString() ?? null,
    finalCode: session.state.code,
    language: session.language,
    recordingUrl: session.recordingUrl,
    timeline: role === "instructor" ? session.timeline.map((entry) => ({ name: name(entry.userId), version: entry.version, at: entry.at.toISOString() })) : [],
    chat: session.chat.map((entry) => ({ name: name(entry.userId), text: entry.text, at: entry.at.toISOString() })),
    polls: role === "instructor" ? session.polls.map((poll) => ({ question: poll.question, answers: poll.answers.map((answer) => ({ name: name(answer.userId), answer: answer.answer })) })) : [],
    attendance: presence.map((row) => ({ name: name(row.userId), minutes: row.minutes.length })),
  };
}

export async function canManageLab(user: SessionUser, programmeId: string): Promise<boolean> {
  if (!z.uuid().safeParse(programmeId).success) return false;
  const programme = await ProgrammeModel.findById(programmeId, { orgId: 1 }).lean();
  return Boolean(programme && (isManager(user) || (await canActForOrg(user, programme.orgId))));
}
