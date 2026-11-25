import { createECDH, randomBytes } from "node:crypto";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { notify } from "@/features/notifications/server/notify";
import { afterQuietHours, PushQueueModel, PushSubscriptionModel, sendDuePushes, subscribeDefinition, unsubscribeDefinition } from "@/features/notifications/server/push";
import { b64u, generateVapidKeys } from "@/lib/push/web-push";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
const vapid = generateVapidKeys();

function device(endpoint = `https://fcm.googleapis.com/fcm/send/${randomBytes(6).toString("hex")}`) {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  return { endpoint, keys: { p256dh: b64u.encode(ua.getPublicKey()), auth: b64u.encode(randomBytes(16)) } };
}

describe("NOTIF-02/05 web push", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    const base = testDeps(db.uri, time.clock).deps;
    deps = { ...base, env: { ...base.env, vapidPublicKey: vapid.publicKey, vapidPrivateKey: vapid.privateKey, vapidSubject: "mailto:info@theadmissionarchitect.com" } };
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("NOTIF-05: quiet hours are 22:00–08:00 in the person's zone", () => {
    // 09:00 UTC = 14:00 in Karachi: send now.
    expect(afterQuietHours(new Date("2026-12-01T09:00:00Z"), "Asia/Karachi").toISOString()).toBe("2026-12-01T09:00:00.000Z");
    // 18:30 UTC = 23:30 Karachi: wait until 08:00 next day = 03:00 UTC.
    expect(afterQuietHours(new Date("2026-12-01T18:30:00Z"), "Asia/Karachi").toISOString()).toBe("2026-12-02T03:00:00.000Z");
    // 21:00 UTC = 02:00 Karachi: wait until 08:00 the same day.
    expect(afterQuietHours(new Date("2026-12-01T21:00:00Z"), "Asia/Karachi").toISOString()).toBe("2026-12-02T03:00:00.000Z");
    // London at 23:00: 08:00 London next day.
    expect(afterQuietHours(new Date("2026-12-01T23:00:00Z"), "Europe/London").toISOString()).toBe("2026-12-02T08:00:00.000Z");
  });

  it("NOTIF-02: devices subscribe and unsubscribe; only real push services are accepted", async () => {
    const student = await makeUser("student");
    const phone = device();
    expectOk(await runAs(subscribeDefinition, phone, student, deps));
    expectOk(await runAs(subscribeDefinition, phone, student, deps));
    expect(await PushSubscriptionModel.countDocuments({ userId: student.id })).toBe(1);
    expect(await runAs(subscribeDefinition, device("https://169.254.169.254/latest/meta-data"), student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(subscribeDefinition, device("http://fcm.googleapis.com/x"), student, deps)).toMatchObject({ ok: false, status: 400 });
    expectOk(await runAs(unsubscribeDefinition, { endpoint: phone.endpoint }, student, deps));
    expect(await PushSubscriptionModel.countDocuments({})).toBe(0);
  });

  it("only subscribed people get pushes; non-urgent ones wait for the morning, session reminders don't", async () => {
    const student = await makeUser("student");
    await notify(student.id, "service.updated", { serviceName: "visa review", status: "quoted", requestId: "r1" }, deps);
    expect(await PushQueueModel.countDocuments({})).toBe(0);
    expectOk(await runAs(subscribeDefinition, device(), student, deps));
    time.set("2026-12-01T18:30:00Z");
    await notify(student.id, "service.updated", { serviceName: "visa review", status: "quoted", requestId: "r1" }, deps);
    await notify(student.id, "booking.reminder", { otherName: "Mona", startsAt: "19:30", bookingId: "b1" }, deps);
    await notify(student.id, "account.notice", { title: "x", message: "y" }, deps);
    const queued = await PushQueueModel.find({}).sort({ notBefore: 1 }).lean();
    expect(queued.map((item) => [item.title, item.urgent, item.notBefore.toISOString()])).toEqual([
      ["Session tomorrow", true, "2026-12-01T18:30:00.000Z"],
      ["Service request update", false, "2026-12-02T03:00:00.000Z"],
    ]);
  });

  it("NOTIF-02 acceptance: a 410 from the push service removes the subscription; the rest are sent", async () => {
    const student = await makeUser("student");
    const live = device();
    const expired = device();
    expectOk(await runAs(subscribeDefinition, live, student, deps));
    expectOk(await runAs(subscribeDefinition, expired, student, deps));
    await notify(student.id, "booking.cancelled", { otherName: "Mona", startsAt: "10:00", bookingId: "b1" } as never, deps);
    const calls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(String(url));
      expect(String((init?.headers as Record<string, string>).Authorization)).toMatch(/^vapid t=.+, k=/);
      return new Response(null, { status: String(url) === expired.endpoint ? 410 : 201 });
    }) as typeof fetch;
    expect(await sendDuePushes(deps, fetchImpl)).toEqual({ pushed: 1, removed: 1 });
    expect(calls.sort()).toEqual([live.endpoint, expired.endpoint].sort());
    expect(await PushSubscriptionModel.countDocuments({})).toBe(1);
    expect((await PushQueueModel.findOne({}).lean())?.status).toBe("sent");
    // Already sent: a second run sends nothing.
    expect(await sendDuePushes(deps, fetchImpl)).toEqual({ pushed: 0, removed: 0 });
  });

  it("without VAPID keys push is off and nothing is sent", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(subscribeDefinition, device(), student, deps));
    await notify(student.id, "booking.reminder", { otherName: "Mona", startsAt: "19:30", bookingId: "b1" }, deps);
    expect(await sendDuePushes({ ...deps, env: { ...deps.env, vapidPublicKey: null, vapidPrivateKey: null } })).toEqual({ pushed: 0, removed: 0 });
  });
});
