import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { CheckInModel, EnrolmentModel, PartnerOrgModel, ProgrammeModel } from "@/features/internships/server/internship.model";
import {
  chatDefinition,
  endSessionDefinition,
  getModuleDefinition,
  getPracticeDefinition,
  joinSessionDefinition,
  moderateDefinition,
  roomDefinition,
  roomOpDefinition,
  saveModuleDefinition,
  savePracticeDefinition,
  saveSessionDefinition,
  sessionRecord,
  startSessionDefinition,
} from "@/features/lab/server/lab";
import { LabSessionModel } from "@/features/lab/server/lab.model";
import type { SessionUser } from "@/lib/auth/session";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2027-01-05T09:55:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let instructor: SessionUser;
let programmeId: string;

async function intern(): Promise<SessionUser> {
  const user = await makeUser("student");
  await EnrolmentModel.collection.insertOne({ _id: crypto.randomUUID() as never, programmeId, orgId: "org-1", studentId: user.id, status: "active", history: [], createdAt: new Date(), updatedAt: new Date() });
  return user;
}

async function liveSession(): Promise<string> {
  const { sessionId } = expectOk(await runAs(saveSessionDefinition, { programmeId, title: "Loops", startAt: "2027-01-05T10:00:00Z", endAt: "2027-01-05T11:00:00Z", language: "python", starterCode: "print(1)" }, instructor, deps));
  expectOk(await runAs(startSessionDefinition, { sessionId }, instructor, deps));
  return sessionId;
}

async function join(user: SessionUser, sessionId: string): Promise<string> {
  return expectOk(await runAs(joinSessionDefinition, { sessionId }, user, deps)).token;
}

describe("LAB live interactive lab", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2027-01-05T09:55:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    instructor = await makeUser("partner");
    await PartnerOrgModel.collection.insertOne({ _id: "org-1" as never, legalName: "Acme", memberIds: [instructor.id], status: "approved", safeguarding: [] });
    programmeId = crypto.randomUUID();
    await ProgrammeModel.collection.insertOne({ _id: programmeId as never, orgId: "org-1", title: "AI Foundations", status: "in_progress" });
  });

  it("LAB-01 acceptance: a locked module can't be fetched before its unlock date", async () => {
    const student = await intern();
    const { moduleId } = expectOk(await runAs(saveModuleDefinition, { programmeId, week: 2, title: "Neural networks", kind: "lesson", body: "Secret week-2 content", unlockAt: "2027-01-12T00:00:00Z" }, instructor, deps));
    expect(await runAs(saveModuleDefinition, { programmeId, week: 1, title: "Mine", kind: "lesson", unlockAt: "2027-01-01T00:00:00Z" }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(getModuleDefinition, { moduleId }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect(expectOk(await runAs(getModuleDefinition, { moduleId }, instructor, deps)).body).toBe("Secret week-2 content");
    expect(await runAs(getModuleDefinition, { moduleId }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
    time.set("2027-01-12T00:00:01Z");
    expect(expectOk(await runAs(getModuleDefinition, { moduleId }, student, deps)).body).toBe("Secret week-2 content");
  });

  it("LAB-02 acceptance: a non-enrolled student and an expired room pass are both refused", async () => {
    const sessionId = await liveSession();
    expect(await runAs(joinSessionDefinition, { sessionId }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
    const student = await intern();
    const token = await join(student, sessionId);
    expectOk(await runAs(roomDefinition, { sessionId, token }, student, deps));
    // A pass is bound to its user: someone else can't use it.
    expect(await runAs(roomDefinition, { sessionId, token }, await intern(), deps)).toMatchObject({ ok: false, status: 401 });
    time.set("2027-01-05T10:56:00Z");
    expect(await runAs(roomDefinition, { sessionId, token }, student, deps)).toMatchObject({ ok: false, status: 401 });
  });

  it("LAB-03 acceptance: a view-only student's edit is rejected and the room keeps the server's code", async () => {
    const sessionId = await liveSession();
    const student = await intern();
    const studentToken = await join(student, sessionId);
    const teacherToken = await join(instructor, sessionId);
    expect(await runAs(roomOpDefinition, { sessionId, token: studentToken, op: { t: "code", v: 1, code: "import os" } }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect((await LabSessionModel.findById(sessionId).lean())?.state).toMatchObject({ code: "print(1)", version: 0 });
    expectOk(await runAs(roomOpDefinition, { sessionId, token: teacherToken, op: { t: "control", driverId: student.id } }, instructor, deps));
    expectOk(await runAs(roomOpDefinition, { sessionId, token: studentToken, op: { t: "code", v: 1, code: "for i in range(3):\n    print(i)" } }, student, deps));
    const view = expectOk(await runAs(roomDefinition, { sessionId, token: teacherToken }, instructor, deps));
    expect(view.state).toMatchObject({ version: 1, driverId: student.id });
    expect((await LabSessionModel.findById(sessionId).lean())?.timeline.map((entry) => entry.userId)).toEqual([student.id]);
  });

  it("LAB-04 acceptance: practice copies are private; the instructor can open any", async () => {
    const sessionId = await liveSession();
    const a = await intern();
    const b = await intern();
    const [tokenA, tokenB, teacherToken] = [await join(a, sessionId), await join(b, sessionId), await join(instructor, sessionId)];
    expectOk(await runAs(roomOpDefinition, { sessionId, token: teacherToken, op: { t: "mode", mode: "practice" } }, instructor, deps));
    expect(expectOk(await runAs(roomDefinition, { sessionId, token: tokenA }, a, deps)).practice.mine).toBe("print(1)");
    expectOk(await runAs(savePracticeDefinition, { sessionId, token: tokenB, code: "print('B solution')" }, b, deps));
    expect(await runAs(getPracticeDefinition, { sessionId, token: tokenA, userId: b.id }, a, deps)).toMatchObject({ ok: false, status: 404 });
    expect(expectOk(await runAs(getPracticeDefinition, { sessionId, token: teacherToken, userId: b.id }, instructor, deps)).code).toBe("print('B solution')");
  });

  it("LAB-05: shared runs are limited to one every few seconds per person", async () => {
    const sessionId = await liveSession();
    const token = await join(instructor, sessionId);
    const output = { t: "output", output: { runId: "r1", status: "ok", text: "1" } };
    expectOk(await runAs(roomOpDefinition, { sessionId, token, op: output }, instructor, deps));
    expect(await runAs(roomOpDefinition, { sessionId, token, op: output }, instructor, deps)).toMatchObject({ ok: false, status: 429 });
  });

  it("LAB-06 acceptance: 20 of 60 minutes is absent, 45 is present; it becomes a VINT check-in", async () => {
    const sessionId = await liveSession();
    const brief = await intern();
    const steady = await intern();
    const briefToken = await join(brief, sessionId);
    const steadyToken = await join(steady, sessionId);
    for (let minute = 0; minute < 60; minute += 1) {
      time.set(new Date(Date.UTC(2027, 0, 5, 10, minute, 10)).toISOString());
      if (minute < 20) expectOk(await runAs(roomDefinition, { sessionId, token: briefToken }, brief, deps));
      if (minute < 45) expectOk(await runAs(roomDefinition, { sessionId, token: steadyToken }, steady, deps));
    }
    expectOk(await runAs(endSessionDefinition, { sessionId }, instructor, deps));
    const checkIn = await CheckInModel.findOne({ programmeId }).lean();
    expect(checkIn?.present).toEqual([steady.id]);
    expect(checkIn?.absent).toEqual([brief.id]);
    expectOk(await runAs(endSessionDefinition, { sessionId }, instructor, deps));
    expect(await CheckInModel.countDocuments({ programmeId })).toBe(1);
  });

  it("LAB-07 acceptance: after the session, the record can't be changed through the API", async () => {
    const sessionId = await liveSession();
    const token = await join(instructor, sessionId);
    expectOk(await runAs(chatDefinition, { sessionId, token, text: "Welcome everyone" }, instructor, deps));
    expectOk(await runAs(endSessionDefinition, { sessionId }, instructor, deps));
    expect(await runAs(roomOpDefinition, { sessionId, token, op: { t: "code", v: 1, code: "x" } }, instructor, deps)).toMatchObject({ ok: false, status: 409 });
    expect(await runAs(chatDefinition, { sessionId, token, text: "late" }, instructor, deps)).toMatchObject({ ok: false, status: 409 });
    expect((await sessionRecord(instructor, sessionId))?.chat.map((entry) => entry.text)).toEqual(["Welcome everyone"]);
  });

  it("LAB-09 acceptance: a removed participant's pass is revoked and rejoining fails; muted chat and a locked room hold", async () => {
    const sessionId = await liveSession();
    const student = await intern();
    const token = await join(student, sessionId);
    const teacherToken = await join(instructor, sessionId);
    expectOk(await runAs(moderateDefinition, { sessionId, token: teacherToken, action: "mute_chat" }, instructor, deps));
    expect(await runAs(chatDefinition, { sessionId, token, text: "hello" }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(chatDefinition, { sessionId, token: teacherToken, text: "Call me on +92 300 1234567" }, instructor, deps)).toMatchObject({ ok: false, status: 422 });
    expect(await runAs(moderateDefinition, { sessionId, token, action: "lock" }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(moderateDefinition, { sessionId, token: teacherToken, action: "lock" }, instructor, deps));
    expect(await runAs(joinSessionDefinition, { sessionId }, await intern(), deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(moderateDefinition, { sessionId, token: teacherToken, action: "remove", userId: student.id }, instructor, deps));
    expect(await runAs(roomDefinition, { sessionId, token }, student, deps)).toMatchObject({ ok: false, status: 401 });
    expect(await runAs(joinSessionDefinition, { sessionId }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "lab.remove" })).toBe(1);
  });
});
