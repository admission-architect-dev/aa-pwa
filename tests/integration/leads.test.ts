import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LeadActivityModel, LeadModel } from "@/features/leads/server/lead.model";
import { joinWaitlistDefinition, submitLeadDefinition } from "@/features/leads/server/lead-submit";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { call, clockState, emailControl, leadDeps, outbox, stubTurnstile } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));

const enquiry = {
  name: "Ayesha Khan",
  email: "ayesha@example.com",
  phone: "+923001234567",
  destination: "UK",
  level: "Masters",
  message: "I want to study law.",
  contactConsent: true,
  marketingConsent: false,
  utm: { source: "instagram", medium: "social", campaign: "launch" },
  turnstileToken: "ok-token",
};

const advance = (ms: number) => {
  clockState.now = new Date(clockState.now.getTime() + ms);
};

describe("LEAD", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
    stubTurnstile();
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.stop();
  });
  beforeEach(async () => {
    outbox.length = 0;
    emailControl.failFor.clear();
    advance(DAY_MS);
    for (const name of ["users", "leads", "leadActivities", "rateLimits", "leadAssignment", "auditLog"]) {
      if (name === "auditLog") continue;
      await LeadModel.db.collection(name).deleteMany({});
    }
  });

  describe("LEAD-01 public enquiry", () => {
    it("creates a new lead with a 24-hour SLA and first-touch UTM", async () => {
      expect(await call(submitLeadDefinition, enquiry, deps)).toEqual({ ok: true, data: { status: "received" } });
      const lead = await LeadModel.findOne({ email: enquiry.email }).lean();
      expect(lead).toMatchObject({ status: "new", source: "enquiry", destination: "UK", level: "Masters", marketingConsent: false });
      expect(lead?.slaDueAt.getTime()).toBe(clockState.now.getTime() + 24 * HOUR_MS);
      expect(lead?.utm).toMatchObject({ source: "instagram", medium: "social", campaign: "launch" });
    });

    it("refuses a missing or failed CAPTCHA with 400", async () => {
      const { turnstileToken: _omit, ...withoutToken } = enquiry;
      const missing = await call(submitLeadDefinition, withoutToken, deps);
      expect(!missing.ok && missing.status).toBe(400);
      const failed = await call(submitLeadDefinition, { ...enquiry, turnstileToken: "bad" }, deps);
      expect(!failed.ok && failed.status).toBe(400);
      expect(await LeadModel.countDocuments()).toBe(0);
    });

    it("allows 5 per IP per hour: the 6th gets 429", async () => {
      const results = [];
      for (let i = 0; i < 6; i += 1) {
        results.push(await call(submitLeadDefinition, { ...enquiry, email: `p${i}@example.com` }, deps, { ip: "198.51.100.9" }));
      }
      expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
      expect(!results[5]?.ok && results[5]?.status).toBe(429);
    });

    it("stores no tags from a <script> message", async () => {
      await call(submitLeadDefinition, { ...enquiry, message: "Hello<script>alert(1)</script> <b>team</b>" }, deps);
      const lead = await LeadModel.findOne({ email: enquiry.email }).lean();
      expect(lead?.lastMessage).toBe("Hello team");
    });

    it("creates a waitlist lead tagged with its source", async () => {
      const outcome = await call(
        joinWaitlistDefinition,
        { name: "Bilal Ahmed", email: "bilal@example.com", destination: "Canada", contactConsent: true, marketingConsent: true, turnstileToken: "ok-token" },
        deps,
      );
      expect(outcome.ok).toBe(true);
      expect(await LeadModel.findOne({ email: "bilal@example.com" }).lean()).toMatchObject({ source: "waitlist", level: null, lastMessage: null, marketingConsent: true });
    });
  });

  describe("LEAD-02 duplicates", () => {
    it("merges a repeat within 30 days: one lead, two activities, same answer", async () => {
      const first = await call(submitLeadDefinition, enquiry, deps);
      advance(DAY_MS);
      const second = await call(submitLeadDefinition, { ...enquiry, message: "Any update?" }, deps);
      expect(second).toEqual(first);
      expect(await LeadModel.countDocuments()).toBe(1);
      const lead = await LeadModel.findOne().lean();
      expect(lead?.submissionCount).toBe(2);
      expect(await LeadActivityModel.countDocuments({ leadId: lead?._id })).toBe(2);
    });

    it("a stranger resubmitting your email can't change your stored details or consent", async () => {
      await call(submitLeadDefinition, { ...enquiry, marketingConsent: false }, deps);
      await call(submitLeadDefinition, { ...enquiry, name: "Someone Else", phone: "+447700900000", destination: "US", marketingConsent: true }, deps);
      const lead = await LeadModel.findOne().lean();
      expect(lead).toMatchObject({ name: "Ayesha Khan", phone: "+923001234567", destination: "UK", marketingConsent: false });
      const activity = await LeadActivityModel.findOne({ leadId: lead?._id, type: "resubmitted" }).lean();
      expect(activity?.data).toMatchObject({ name: "Someone Else", destination: "US" });
    });

    it("keeps the first UTM and fills a waitlist lead's empty level and message", async () => {
      await call(joinWaitlistDefinition, { name: "Ayesha Khan", email: enquiry.email, destination: "UK", contactConsent: true, marketingConsent: false, utm: { source: "first" }, turnstileToken: "ok-token" }, deps);
      await call(submitLeadDefinition, enquiry, deps);
      const lead = await LeadModel.findOne().lean();
      expect(lead).toMatchObject({ level: "Masters", lastMessage: enquiry.message });
      expect(lead?.utm.source).toBe("first");
    });

    it("simultaneous submissions make one lead with every activity", async () => {
      const results = await Promise.all(Array.from({ length: 2 }, () => call(submitLeadDefinition, enquiry, deps)));
      expect(results.every((r) => r.ok)).toBe(true);
      expect(await LeadModel.countDocuments()).toBe(1);
      expect(await LeadActivityModel.countDocuments()).toBe(2);
    });

    it("keeps an open lead's timer on a repeat", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      const before = await LeadModel.findOne().lean();
      advance(5 * HOUR_MS);
      await call(submitLeadDefinition, enquiry, deps);
      expect((await LeadModel.findOne().lean())?.slaDueAt).toEqual(before?.slaDueAt);
    });

    it("reopens a lost lead with a fresh timer", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await LeadModel.updateOne({}, { $set: { status: "lost", lostReason: "No reply", slaAlertedAt: clockState.now } });
      advance(DAY_MS);
      await call(submitLeadDefinition, enquiry, deps);
      const lead = await LeadModel.findOne().lean();
      expect(lead).toMatchObject({ status: "new", lostReason: null, slaAlertedAt: null });
      expect(lead?.slaDueAt.getTime()).toBe(clockState.now.getTime() + 24 * HOUR_MS);
    });

    it("leaves a converted lead converted", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await LeadModel.updateOne({}, { $set: { status: "converted" } });
      await call(submitLeadDefinition, enquiry, deps);
      expect((await LeadModel.findOne().lean())?.status).toBe("converted");
    });

    it("starts a new lead after 30 days", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      advance(31 * DAY_MS);
      await call(submitLeadDefinition, enquiry, deps);
      expect(await LeadModel.countDocuments({ email: enquiry.email })).toBe(2);
      expect(await LeadModel.countDocuments({ currentEmail: enquiry.email })).toBe(1);
    });
  });
});
