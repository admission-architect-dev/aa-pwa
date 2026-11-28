import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { draftQuestionsDefinition } from "@/features/mock-engine/server/ai-drafts";
import { transitionQuestionDefinition } from "@/features/mock-engine/server/authoring";
import { QuestionModel, StimulusModel } from "@/features/mock-engine/server/engine.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import type { AiGateway, AiRequest } from "@/lib/ai/gateway";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
const choice = (answer: string, stem = "What is 2 + 2?") => ({ type: "single_choice", stem, options: ["3", "4", "5", "6"], answer, explanation: "Add the numbers.", skills: ["Arithmetic", "mental maths!"] });

let reply: (request: AiRequest<unknown>) => unknown = () => ({ passageTitle: "", passage: "", items: [choice("B")] });
const requests: AiRequest<unknown>[] = [];
const fakeAi: AiGateway = {
  completeJson: async (request) => {
    requests.push(request as AiRequest<unknown>);
    return request.schema.parse(reply(request as AiRequest<unknown>));
  },
};
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway };
const draft = (overrides: Record<string, unknown> = {}) => ({ exam: "GRE", section: "quantitative", count: 1, difficulty: 3, ...overrides });

describe("MOCK-01 AI drafts for the question bank", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = { ...testDeps(db.uri, time.clock).deps, ai: fakeAi };
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    reply = () => ({ passageTitle: "", passage: "", items: [choice("B")] });
    requests.length = 0;
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("saves valid items as AI-marked drafts; broken ones are left out; nothing goes live", async () => {
    const editor = await makeUser("content_editor");
    reply = () => ({ passageTitle: "", passage: "", items: [choice("b"), choice("F"), { ...choice("A"), options: ["only"] }] });
    const result = expectOk(await runAs(draftQuestionsDefinition, draft({ count: 3, topic: "number sense" }), editor, deps));
    expect(result).toEqual({ created: 1, rejected: 2, passageId: null });
    const saved = await QuestionModel.find({}).lean();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ status: "draft", origin: "ai_reviewed", answer: ["4"], createdBy: editor.id, reviewedBy: null, version: 1, skillTags: ["arithmetic", "mental-maths"] });
    expect(saved[0]!.originNote).toContain("Check the facts");
    expect(requests[0]!.system).toContain("Never copy");
    expect(requests[0]!.user).toContain("<topic>number sense</topic>");
    expect(await AuditEntryModel.countDocuments({ action: "mock.ai_drafted" })).toBe(1);
  });

  it("reading sets get one shared passage linked to every question", async () => {
    const editor = await makeUser("content_editor");
    reply = () => ({
      passageTitle: "Bees and cities",
      passage: "Urban beekeeping has grown quickly over the last decade. ".repeat(10),
      items: [{ type: "true_false_not_given", stem: "Urban beekeeping has grown.", options: [], answer: "true", explanation: "Stated in line 1.", skills: ["detail"] }, choice("B", "Which number is even?")],
    });
    const result = expectOk(await runAs(draftQuestionsDefinition, draft({ exam: "IELTS", section: "reading", count: 2 }), editor, deps));
    expect(result.created).toBe(2);
    const passage = await StimulusModel.findById(result.passageId).lean();
    expect(passage).toMatchObject({ title: "Bees and cities", kind: "passage", origin: "ai_reviewed" });
    const saved = await QuestionModel.find({}).sort({ type: 1 }).lean();
    expect(saved.map((question) => [question.type, question.answer[0], question.stimulusId])).toEqual([
      ["single_choice", "4", result.passageId],
      ["true_false_not_given", "TRUE", result.passageId],
    ]);
  });

  it("essays use the chosen rubric and its minimum words", async () => {
    const editor = await makeUser("content_editor");
    reply = () => ({ passageTitle: "", passage: "", items: [{ type: "essay", stem: "Some people believe that...", options: [], answer: "", explanation: "Take a clear position.", skills: ["opinion"] }] });
    expect(await runAs(draftQuestionsDefinition, draft({ exam: "IELTS", section: "writing" }), editor, deps)).toMatchObject({ ok: false, status: 400 });
    expectOk(await runAs(draftQuestionsDefinition, draft({ exam: "IELTS", section: "writing", rubric: "ielts_task2" }), editor, deps));
    expect(await QuestionModel.findOne({}).lean()).toMatchObject({ type: "essay", rubric: "ielts_task2", minWords: 250, answer: [] });
  });

  it("listening can't be drafted, students can't draft, and an Admin still publishes", async () => {
    const editor = await makeUser("content_editor");
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    expect(await runAs(draftQuestionsDefinition, draft({ exam: "IELTS", section: "listening" }), editor, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(draftQuestionsDefinition, draft(), student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(requests).toHaveLength(0);
    expectOk(await runAs(draftQuestionsDefinition, draft(), editor, deps));
    const question = await QuestionModel.findOne({}).lean();
    // Straight to live is refused: the normal review workflow applies.
    expect(await runAs(transitionQuestionDefinition, { questionId: question!._id, to: "live" }, admin, deps)).toMatchObject({ ok: false, status: 409 });
    expectOk(await runAs(transitionQuestionDefinition, { questionId: question!._id, to: "in_review" }, editor, deps));
    expectOk(await runAs(transitionQuestionDefinition, { questionId: question!._id, to: "live" }, admin, deps));
  });

  it("if nothing passes the checks, no orphan passage is kept", async () => {
    const editor = await makeUser("content_editor");
    reply = () => ({ passageTitle: "T", passage: "A long passage about rivers and how they shape valleys over time. ".repeat(5), items: [choice("Z")] });
    expect(expectOk(await runAs(draftQuestionsDefinition, draft({ exam: "IELTS", section: "reading" }), editor, deps))).toEqual({ created: 0, rejected: 1, passageId: null });
    expect(await StimulusModel.countDocuments({})).toBe(0);
  });
});
