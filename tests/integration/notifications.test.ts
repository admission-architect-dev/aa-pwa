import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { NOTIFICATION_TYPES, type NotificationType, renderEmail, renderNotification } from "@/features/notifications/notification-types";
import {
  listFailedDeliveries,
  listOwnNotifications,
  markAllReadDefinition,
  markNotificationReadDefinition,
  retryDeliveryDefinition,
  updatePreferencesDefinition,
} from "@/features/notifications/server/notification-center";
import { DeliveryModel, NotificationModel } from "@/features/notifications/server/notification.model";
import { notify, sendDueEmails, sendQueuedEmails } from "@/features/notifications/server/notify";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock();
let failing = false;
const sent: { to: string; subject: string; text: string }[] = [];
let deps: ReturnType<typeof testDeps>["deps"];

describe("NOTIF notifications", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock, {
      send: async (message) => {
        if (failing) throw new Error("provider down\nwith details");
        sent.push(message);
      },
    }).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    failing = false;
    sent.length = 0;
    time.set("2026-11-24T09:00:00Z");
    for (const name of ["users", "notifications", "notificationDeliveries", "notificationPreferences"]) {
      await mongoose.connection.collection(name).deleteMany({});
    }
  });

  it("NOTIF-01: stores the in-app copy and emails it", async () => {
    const student = await makeUser("student");
    const result = await notify(student.id, "booking.confirmed", { mentorName: "Sara", startsAt: "1 Dec, 10:00", bookingId: "b1" }, deps);
    await sendQueuedEmails(result.deliveryIds, deps);
    const { items, unread } = await listOwnNotifications(student);
    expect(unread).toBe(1);
    expect(items[0]).toMatchObject({ title: "Session booked", href: "/mentorship/b1", read: false });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain("http://localhost:3000/mentorship/b1");
  });

  it("NOTIF-01 acceptance: turning off an optional category stops those emails, transactional ones still go", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(updatePreferencesDefinition, { emailOn: [] }, student, deps));
    const reminder = await notify(student.id, "booking.reminder", { otherName: "Sara", startsAt: "tomorrow", bookingId: "b1" }, deps);
    const confirmation = await notify(student.id, "booking.confirmed", { mentorName: "Sara", startsAt: "1 Dec", bookingId: "b1" }, deps);
    expect(reminder.deliveryIds).toEqual([]);
    expect(reminder.notificationId).not.toBeNull();
    expect(confirmation.deliveryIds).toHaveLength(1);
  });

  it("sends nothing to a deactivated account", async () => {
    const student = await makeUser("student", { status: "deactivated" });
    const result = await notify(student.id, "account.notice", { title: "Hi", message: "x" }, deps);
    expect(result).toEqual({ notificationId: null, deliveryIds: [] });
  });

  it("NOTIF-03: retries 3 times with growing gaps, then dead-letters, and an admin can retry", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    failing = true;
    const { deliveryIds } = await notify(student.id, "payment.refunded", { amount: "PKR 1,000", orderId: "o1" }, deps);
    await sendQueuedEmails(deliveryIds, deps);
    const id = deliveryIds[0] ?? "";
    let record = await DeliveryModel.findById(id).lean();
    expect(record).toMatchObject({ status: "pending", attempts: 1 });
    expect(record?.lastError).toBe("provider down with details");

    // Not due yet: the job leaves it alone.
    expect((await sendDueEmails(deps)).processed).toBe(0);
    for (const minutes of [1, 5, 25]) {
      time.advanceMinutes(minutes);
      expect((await sendDueEmails(deps)).processed).toBe(1);
    }
    record = await DeliveryModel.findById(id).lean();
    expect(record).toMatchObject({ status: "dead", attempts: 4 });
    expect((await listFailedDeliveries()).dead.map((item) => item.id)).toEqual([id]);

    // Provider back: an admin retries and it goes out.
    failing = false;
    const student2 = await makeUser("student");
    expect((await runAs(retryDeliveryDefinition, { deliveryId: id }, student2, deps)).ok).toBe(false);
    expectOk(await runAs(retryDeliveryDefinition, { deliveryId: id }, admin, deps));
    await sendDueEmails(deps);
    expect(await DeliveryModel.findById(id).lean()).toMatchObject({ status: "sent" });
    expect(sent).toHaveLength(1);
  });

  it("NOTIF-03 acceptance: during an outage nothing is lost; everything goes once the provider recovers", async () => {
    const student = await makeUser("student");
    failing = true;
    for (let i = 0; i < 3; i += 1) {
      const { deliveryIds } = await notify(student.id, "account.notice", { title: "T", message: "M" }, deps);
      expect(deliveryIds).toEqual([]); // in-app only type
    }
    const queued = await Promise.all([1, 2, 3].map((n) => notify(student.id, "payment.succeeded", { productName: `P${n}`, amount: "PKR 1", orderId: `o${n}` }, deps)));
    await sendQueuedEmails(queued.flatMap((item) => item.deliveryIds), deps);
    failing = false;
    time.advanceMinutes(1);
    await sendDueEmails(deps);
    expect(sent.map((message) => message.subject)).toEqual(["Payment received", "Payment received", "Payment received"]);
  });

  it("never sends one email twice when two job runs overlap", async () => {
    const student = await makeUser("student");
    await notify(student.id, "payment.succeeded", { productName: "P", amount: "PKR 1", orderId: "o" }, deps);
    await Promise.all([sendDueEmails(deps), sendDueEmails(deps), sendDueEmails(deps)]);
    expect(sent).toHaveLength(1);
  });

  it("RBAC-02: people can only mark their own notifications read", async () => {
    const owner = await makeUser("student");
    const other = await makeUser("student");
    const { notificationId } = await notify(owner.id, "account.notice", { title: "T", message: "M" }, deps);
    const denied = await runAs(markNotificationReadDefinition, { notificationId }, other, deps);
    expect(denied).toMatchObject({ ok: false, status: 404 });
    expectOk(await runAs(markNotificationReadDefinition, { notificationId }, owner, deps));
    expect((await NotificationModel.findById(notificationId).lean())?.readAt).not.toBeNull();
    await notify(owner.id, "account.notice", { title: "T2", message: "M" }, deps);
    expect(expectOk(await runAs(markAllReadDefinition, {}, owner, deps)).updated).toBe(1);
    expect((await runAs(markAllReadDefinition, {}, null, deps)).ok).toBe(false);
  });
});

describe("NOTIF-04: templates never include sensitive data", () => {
  const FORBIDDEN = [/password/i, /\b\d{6}\b/, /token=/i, /\b(?:\d[ -]?){13,19}\b/, /\bcvv\b/i, /one-time code/i];

  it("renders every type with sample values and finds no forbidden pattern", () => {
    for (const kind of Object.keys(NOTIFICATION_TYPES) as NotificationType[]) {
      const fields: readonly string[] = NOTIFICATION_TYPES[kind].fields;
      const data = Object.fromEntries(fields.map((field) => [field, `sample-${field}`]));
      const content = renderNotification(kind, data as never);
      const email = renderEmail(content, "https://example.com", "Ayesha");
      for (const text of [content.title, content.body, email.subject, email.text]) {
        for (const pattern of FORBIDDEN) expect(text, `${kind}: ${pattern}`).not.toMatch(pattern);
      }
      expect(email.subject.length).toBeLessThanOrEqual(120);
    }
  });

  it("refuses to render with a missing field", () => {
    expect(() => renderNotification("booking.confirmed", { mentorName: "A" } as never)).toThrow(/missing/);
  });
});
