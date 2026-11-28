import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eraseUser } from "@/features/profiles/server/privacy";
import {
  closeTicketDefinition,
  deleteAllConversationsDefinition,
  getConversation,
  getTicket,
  listConversations,
  MAX_OPEN_TICKETS,
  openTicketDefinition,
  recordTurn,
  replyTicketDefinition,
  runSupportJob,
  shareConversationDefinition,
  sharedConversationsOf,
} from "@/features/support/server/support";
import { ConversationModel, SupportTicketModel } from "@/features/support/server/support.model";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
const reply = (answer: string) => ({ status: "answered" as const, answer, citations: [{ title: "Guide", href: "/guides/x" }] });

describe("KB-06/07 chat history and human handoff", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("KB-06: only the owner reads a chat; mentors only when shared and assigned; the owner can delete all", async () => {
    const student = await makeUser("student");
    const id = await recordTurn(student.id, null, "Which UK universities take a 2:2?", reply("Several do."), deps.env, time.clock.now());
    expect((await listConversations(student, deps.env))[0]).toMatchObject({ title: "Which UK universities take a 2:2?", turns: 1, shared: false });
    expect((await getConversation(student, id, deps.env))?.turns[0]?.answer).toBe("Several do.");
    const mentor = await makeUser("mentor");
    expect(await getConversation(await makeUser("student"), id, deps.env)).toBeNull();
    expect(await getConversation(mentor, id, deps.env)).toBeNull();
    await mongoose.connection.collection("bookings").insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expect(await getConversation(mentor, id, deps.env)).toBeNull();
    expectOk(await runAs(shareConversationDefinition, { conversationId: id, shared: true }, student, deps));
    expect(await getConversation(mentor, id, deps.env)).not.toBeNull();
    expect(await sharedConversationsOf(mentor, student.id, deps.env)).toHaveLength(1);
    expect(await getConversation(await makeUser("admin"), id, deps.env)).toBeNull();
    expect(expectOk(await runAs(deleteAllConversationsDefinition, {}, student, deps)).deleted).toBe(1);
  });

  it("KB-06: chats past the retention period are deleted by the job", async () => {
    const student = await makeUser("student");
    await recordTurn(student.id, null, "Old question", reply("Old answer"), deps.env, time.clock.now());
    time.set("2027-06-01T09:00:00Z");
    await recordTurn(student.id, null, "New question", reply("New answer"), deps.env, time.clock.now());
    time.set("2027-12-15T09:00:00Z");
    expect((await runSupportJob(deps)).conversationsDeleted).toBe(1);
    expect(await ConversationModel.countDocuments({})).toBe(1);
  });

  it("KB-07, QA bug #22: a question sent without a chat shows no transcript, not 'can't be read'", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const { ticketId } = expectOk(await runAs(openTicketDefinition, { topic: "account", message: "I can't see my booking anywhere." }, student, deps));
    const ticket = await getTicket(admin, ticketId, deps.env, time.clock.now());
    expect(ticket?.transcript).toBe("");
    expect(ticket?.messages[0]?.text).toBe("I can't see my booking anywhere.");
  });

  it("KB-07 acceptance: a handoff creates a ticket with the transcript, acknowledges the student and tracks the reply time", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const conversationId = await recordTurn(student.id, null, "Can I get a scholarship?", reply("Some universities offer them."), deps.env, time.clock.now());
    expect(await runAs(openTicketDefinition, { conversationId, topic: "costs" }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
    const { ticketId } = expectOk(await runAs(openTicketDefinition, { conversationId, topic: "costs", priority: "high", message: "My deadline is next week." }, student, deps));
    const ticket = await getTicket(admin, ticketId, deps.env, time.clock.now());
    expect(ticket?.transcript).toContain("Student: Can I get a scholarship?");
    expect(ticket?.transcript).toContain("Assistant: Some universities offer them.");
    expect(ticket).toMatchObject({ priority: "high", status: "open" });
    expect(JSON.stringify(await SupportTicketModel.findById(ticketId).lean())).not.toContain("scholarship");
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: student.id, type: "support.ticket_created" })).toBe(1);
    expect(await getTicket(await makeUser("student"), ticketId, deps.env, time.clock.now())).toBeNull();
    expect(await getTicket(await makeUser("mentor"), ticketId, deps.env, time.clock.now())).toBeNull();

    // High priority: half of the 24-hour reply time. The alert goes out once, before it's due.
    time.set("2026-12-01T19:00:00Z");
    expect((await runSupportJob(deps)).alerted).toBe(1);
    expect((await runSupportJob(deps)).alerted).toBe(0);

    expectOk(await runAs(replyTicketDefinition, { ticketId, text: "Yes: here are three options." }, admin, deps));
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: student.id, type: "support.replied" })).toBe(1);
    expect((await getTicket(student, ticketId, deps.env, time.clock.now()))?.status).toBe("answered");
    expectOk(await runAs(replyTicketDefinition, { ticketId, text: "Thanks!" }, student, deps));
    expectOk(await runAs(closeTicketDefinition, { ticketId }, student, deps));
    expect(await runAs(replyTicketDefinition, { ticketId, text: "One more" }, student, deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("KB-07: a question without a chat needs a message; open questions are capped", async () => {
    const student = await makeUser("student");
    expect(await runAs(openTicketDefinition, { topic: "visa" }, student, deps)).toMatchObject({ ok: false, status: 400 });
    for (let index = 0; index < MAX_OPEN_TICKETS; index += 1) expectOk(await runAs(openTicketDefinition, { topic: "visa", message: `Question number ${index} about my visa` }, student, deps));
    expect(await runAs(openTicketDefinition, { topic: "visa", message: "Yet another visa question" }, student, deps)).toMatchObject({ ok: false, status: 422 });
  });

  it("deleting an account removes chats and tickets", async () => {
    const student = await makeUser("student");
    await recordTurn(student.id, null, "Hello there", reply("Hi"), deps.env, time.clock.now());
    expectOk(await runAs(openTicketDefinition, { topic: "other", message: "Please call me back about fees" }, student, deps));
    await eraseUser(student.id);
    expect(await ConversationModel.countDocuments({})).toBe(0);
    expect(await SupportTicketModel.countDocuments({})).toBe(0);
  });
});
