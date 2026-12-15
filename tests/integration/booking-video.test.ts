import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { bookSessionDefinition, cancelBookingDefinition, confirmFreeBookingDefinition, mentorCancelBookingDefinition } from "@/features/bookings/server/booking-flow";
import { bookingIcsDefinition, getBookingDetail } from "@/features/bookings/server/booking-queries";
import { getCallView, joinCallDefinition } from "@/features/bookings/server/booking-video";
import { BookingModel } from "@/features/bookings/server/booking.model";
import { createSessionTypeDefinition, setMentorListedDefinition, updateMentorProfileDefinition } from "@/features/bookings/server/mentors";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import type { SessionUser } from "@/lib/auth/session";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";
import { DailyError, type DailyClient, type DailyRoomProperties, type DailyTokenProperties } from "@/lib/video/daily";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

/** A fake Daily: records rooms, tokens and deletions; can be made to fail like an outage. */
function fakeDaily() {
  const state = {
    down: false,
    rooms: new Map<string, DailyRoomProperties>(),
    tokens: [] as DailyTokenProperties[],
    deleted: [] as string[],
  };
  const outage = () => {
    if (state.down) throw new DailyError(503, "unavailable");
  };
  const client: DailyClient = {
    upsertRoom: async (name, properties) => {
      outage();
      state.rooms.set(name, properties);
    },
    deleteRoom: async (name) => {
      outage();
      state.rooms.delete(name);
      state.deleted.push(name);
    },
    createMeetingToken: async (properties) => {
      outage();
      state.tokens.push(properties);
      return `token-${state.tokens.length}`;
    },
  };
  return { state, client };
}

const time = movableClock("2026-12-01T00:00:00Z");
let deps: ServerDeps;
let daily: ReturnType<typeof fakeDaily>;
let mentor: SessionUser;
let admin: SessionUser;
let freeType: string;

/** 10:00 Karachi on 3 Dec 2026 = 05:00 UTC; the free session lasts 30 minutes. */
const START = "2026-12-03T05:00:00.000Z";
const END = "2026-12-03T05:30:00.000Z";
const OPENS = Date.parse(START) - 10 * MINUTE_MS;
const CLOSES = Date.parse(END) + 30 * MINUTE_MS;

async function confirmedBookingAt(student: SessionUser, startAt: string, booker: SessionUser = student): Promise<string> {
  const input = { mentorId: mentor.id, sessionTypeId: freeType, startAt, idempotencyKey: crypto.randomUUID(), useCredit: false, ...(booker.id === student.id ? {} : { studentId: student.id }) };
  const { bookingId } = expectOk(await runAs(bookSessionDefinition, input, booker, deps));
  expectOk(await runAs(confirmFreeBookingDefinition, { bookingId }, mentor, deps));
  return bookingId;
}

const confirmedBooking = (student: SessionUser, booker: SessionUser = student) => confirmedBookingAt(student, START, booker);
const join = (bookingId: string, user: SessionUser) => runAs(joinCallDefinition, { bookingId }, user, deps);

async function linkGuardian(guardian: SessionUser, student: SessionUser, status: "accepted" | "pending" = "accepted") {
  const now = new Date();
  await GuardianLinkModel.create({ _id: crypto.randomUUID(), guardianId: guardian.id, studentId: student.id, status, consentAt: now, ip: null, userAgent: null, policyVersion: "test", createdAt: now, updatedAt: now });
}

describe("BOOK-05 Daily video calls", () => {
  let stop: () => Promise<void>;
  let baseDeps: ServerDeps;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    baseDeps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-01T00:00:00Z");
    daily = fakeDaily();
    deps = { ...baseDeps, env: { ...baseDeps.env, dailyApiKey: null, dailyDomain: "admissionarchitect.daily.co" }, daily: daily.client };
    for (const name of await mongoose.connection.db!.listCollections().toArray()) {
      if (!name.name.startsWith("system.")) await mongoose.connection.collection(name.name).deleteMany({});
    }
    admin = await makeUser("admin");
    mentor = await makeUser("mentor", { name: "Sara Mentor" });
    expectOk(
      await runAs(
        updateMentorProfileDefinition,
        { headline: "UK admissions", bio: "", destinations: ["GB"], timeZone: "Asia/Karachi", weeklyRules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })) },
        mentor,
        deps,
      ),
    );
    expectOk(await runAs(setMentorListedDefinition, { mentorId: mentor.id, listed: true }, admin, deps));
    freeType = expectOk(
      await runAs(createSessionTypeDefinition, { name: "Discovery call", description: "", durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeHours: 12, maxAdvanceDays: 60, productId: null }, admin, deps),
    ).id;
  });

  it("confirming names a private room (not a Jitsi link) and creates it with the agreed properties", async () => {
    const bookingId = await confirmedBooking(await makeUser("student"));
    const booking = await BookingModel.findById(bookingId).lean();
    expect(booking?.meetingUrl).toBeNull();
    expect(booking?.dailyRoomName).toMatch(new RegExp(`^aa-${bookingId.slice(0, 8)}-[0-9a-f]{24}$`));
    expect(daily.state.rooms.get(booking!.dailyRoomName!)).toEqual({
      exp: CLOSES / 1000,
      eject_at_room_exp: true,
      enable_prejoin_ui: true,
      enable_knocking: false,
      enable_screenshare: true,
      // No in-call chat: Daily's chat has a "Download chat" button we can't hide (not recorded, under-18s).
      enable_chat: false,
      start_video_off: false,
      max_participants: 2,
    });
    const other = await BookingModel.findById(await confirmedBookingAt(await makeUser("student"), "2026-12-04T05:00:00.000Z")).lean();
    expect(other?.dailyRoomName).not.toBe(booking?.dailyRoomName);
  });

  it("a Daily outage doesn't block confirmation; the room is created on first join instead", async () => {
    daily.state.down = true;
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    const booking = await BookingModel.findById(bookingId).lean();
    expect(booking?.status).toBe("confirmed");
    expect(daily.state.rooms.size).toBe(0);

    daily.state.down = false;
    time.set(new Date(OPENS).toISOString());
    const joined = expectOk(await join(bookingId, student));
    expect(joined.roomUrl).toBe(`https://admissionarchitect.daily.co/${booking!.dailyRoomName}`);
    expect(daily.state.rooms.has(booking!.dailyRoomName!)).toBe(true);
  });

  it("an outage while joining gives a friendly 503, not a crash", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    time.set(START);
    daily.state.down = true;
    expect(await join(bookingId, student)).toMatchObject({ ok: false, status: 503, code: "DEPENDENCY_UNAVAILABLE" });
  });

  it("tokens are per person: name from the profile, owner only for the mentor, expiring with the room", async () => {
    const student = await makeUser("student", { name: "Ali Khan" });
    const bookingId = await confirmedBooking(student);
    time.set(START);
    const studentJoin = expectOk(await join(bookingId, student));
    const mentorJoin = expectOk(await join(bookingId, mentor));
    expect(studentJoin.token).not.toBe(mentorJoin.token);
    const room = (await BookingModel.findById(bookingId).lean())!.dailyRoomName!;
    expect(daily.state.tokens).toEqual([
      { room_name: room, user_name: "Ali Khan", is_owner: false, exp: CLOSES / 1000, eject_at_token_exp: true },
      { room_name: room, user_name: "Sara Mentor", is_owner: true, exp: CLOSES / 1000, eject_at_token_exp: true },
    ]);
    // The response carries the room address and a token, never the API key.
    expect(Object.keys(studentJoin).sort()).toEqual(["roomUrl", "token"]);
  });

  it("access: the student, the parent who booked, an accepted guardian and the mentor may join; everyone else gets 404", async () => {
    const student = await makeUser("student");
    const parent = await makeUser("parent");
    await linkGuardian(parent, student);
    const bookingId = await confirmedBooking(student, parent);
    const guardian = await makeUser("parent");
    await linkGuardian(guardian, student);
    time.set(START);
    for (const user of [student, parent, guardian, mentor]) expectOk(await join(bookingId, user));

    const pendingGuardian = await makeUser("parent");
    await linkGuardian(pendingGuardian, student, "pending");
    const otherMentor = await makeUser("mentor");
    for (const user of [await makeUser("student"), pendingGuardian, otherMentor, admin, await makeUser("super_admin")]) {
      expect(await join(bookingId, user)).toMatchObject({ ok: false, status: 404 });
      expect(await getCallView(user, bookingId, time.clock.now())).toBeNull();
    }
    expect(await getCallView(student, bookingId, time.clock.now())).toMatchObject({ role: "student", otherName: "Sara Mentor", state: "open", durationMinutes: 30 });
    expect(await getCallView(mentor, bookingId, time.clock.now())).toMatchObject({ role: "mentor" });
    expect(await getCallView(guardian, bookingId, time.clock.now())).toMatchObject({ role: "guardian" });
    expect(await join(crypto.randomUUID(), student)).toMatchObject({ ok: false, status: 404 });
  });

  it("join window edges: from 10 minutes before the start to 30 minutes after the end, inclusive", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    const cases: [number, boolean, string][] = [
      [OPENS - 1000, false, "before"],
      [OPENS, true, "open"],
      [Date.parse(START), true, "open"],
      [Date.parse(END), true, "open"],
      [CLOSES, true, "open"],
      [CLOSES + 1000, false, "after"],
    ];
    for (const [at, allowed, phase] of cases) {
      time.set(new Date(at).toISOString());
      const result = await join(bookingId, student);
      expect(result.ok, new Date(at).toISOString()).toBe(allowed);
      if (!allowed) expect(result).toMatchObject({ status: 409, code: "INVALID_STATE" });
      expect((await getCallView(student, bookingId, time.clock.now()))?.state).toBe(phase);
      expect((await getBookingDetail(student, bookingId, time.clock.now()))?.video?.phase).toBe(phase);
    }
  });

  it("cancelling deletes the room, and nobody can join a cancelled session", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    const room = (await BookingModel.findById(bookingId).lean())!.dailyRoomName!;
    expectOk(await runAs(cancelBookingDefinition, { bookingId }, student, deps));
    expect(daily.state.deleted).toEqual([room]);
    expect(daily.state.rooms.has(room)).toBe(false);
    time.set(START);
    expect(await join(bookingId, student)).toMatchObject({ ok: false, status: 409 });
    expect((await getCallView(student, bookingId, time.clock.now()))?.state).toBe("cancelled");
  });

  it("a mentor cancelling deletes the room too; a Daily outage then doesn't block the cancellation", async () => {
    const first = await confirmedBooking(await makeUser("student"));
    const room = (await BookingModel.findById(first).lean())!.dailyRoomName!;
    expectOk(await runAs(mentorCancelBookingDefinition, { bookingId: first }, mentor, deps));
    expect(daily.state.deleted).toEqual([room]);

    const second = await confirmedBookingAt(await makeUser("student"), "2026-12-04T05:00:00.000Z");
    daily.state.down = true;
    expectOk(await runAs(mentorCancelBookingDefinition, { bookingId: second }, mentor, deps));
    expect((await BookingModel.findById(second).lean())?.status).toBe("cancelled");
  });

  it("existing bookings confirmed with a Jitsi link keep it; they get no Daily token", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    await BookingModel.updateOne({ _id: bookingId }, { $set: { dailyRoomName: null, meetingUrl: "https://meet.jit.si/AdmissionArchitect-old" } });
    time.set(START);
    expect((await getCallView(student, bookingId, time.clock.now()))?.legacyMeetingUrl).toBe("https://meet.jit.si/AdmissionArchitect-old");
    expect(await join(bookingId, student)).toMatchObject({ ok: false, status: 409 });
  });

  it("without a Daily key (local), joining says video isn't set up instead of failing", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    deps = { ...deps, daily: undefined };
    time.set(START);
    expect(await join(bookingId, student)).toMatchObject({ ok: false, status: 503, message: "Video calls aren't set up here yet." });
  });

  it("the calendar file points at our own call page, never at Daily", async () => {
    const student = await makeUser("student");
    const bookingId = await confirmedBooking(student);
    const forStudent = expectOk(await runAs(bookingIcsDefinition, { id: bookingId }, student, deps)).text;
    expect(forStudent).toContain(`URL:http://localhost:3000/mentorship/${bookingId}/call`);
    const forMentor = expectOk(await runAs(bookingIcsDefinition, { id: bookingId }, mentor, deps)).text;
    expect(forMentor).toContain(`URL:http://localhost:3000/mentor/bookings/${bookingId}/call`);
    expect(forStudent + forMentor).not.toMatch(/daily\.co|jit\.si/);
  });
});
