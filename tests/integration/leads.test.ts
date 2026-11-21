import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { consumeVerificationToken, issueVerificationLink } from "@/features/auth/server/email-verification";
import { finishAccountDefinition } from "@/features/auth/server/google-flows";
import { LeadActivityModel, LeadModel } from "@/features/leads/server/lead.model";
import { csvCell, exportLeadsDefinition, marketingAudience, marketingEmailHeaders, unsubscribeLeadDefinition, unsubscribeToken } from "@/features/leads/server/lead-consent";
import { leadSlaJobDefinition, runLeadSlaCheck } from "@/features/leads/server/lead-sla";
import { changeLeadStatusDefinition, getLeadDefinition, listLeadsDefinition } from "@/features/leads/server/lead-staff";
import { joinWaitlistDefinition, submitLeadDefinition } from "@/features/leads/server/lead-submit";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { UserModel } from "@/lib/auth/user.model";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { call, clockState, emailControl, leadDeps, outbox, stubTurnstile } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
// A test header stands in for a signed-in session; the real session is covered by the auth tests.
vi.mock("@/lib/auth/session", async () => {
  const { permissionsFor, isRole } = await import("@/lib/permissions/roles");
  return {
    getSessionUser: async (headers: Headers) => {
      const id = headers.get("x-test-user");
      const role = headers.get("x-test-role");
      if (!id || !role || !isRole(role)) return null;
      return { id, role, status: headers.get("x-test-status") ?? "active", permissions: permissionsFor(role), sessionId: `session-${id}` };
    },
  };
});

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

async function addUser(id: string, role: Role, status: "active" | "suspended" = "active") {
  await UserModel.create({
    _id: id,
    name: `Staff ${id}`,
    email: `${id}@staff.example.com`,
    emailVerified: true,
    role,
    status,
    createdAt: clockState.now,
    updatedAt: clockState.now,
  });
}

const as = (id: string, role: Role) => ({ headers: { "x-test-user": id, "x-test-role": role } });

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
      const missing = await call(submitLeadDefinition, { ...enquiry, turnstileToken: undefined }, deps);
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

    it("a stranger can't plant details on a waitlist lead's empty fields", async () => {
      await call(joinWaitlistDefinition, { name: "Ayesha Khan", email: enquiry.email, destination: "UK", contactConsent: true, marketingConsent: false, utm: { source: "first" }, turnstileToken: "ok-token" }, deps);
      await call(submitLeadDefinition, { ...enquiry, name: "Someone Else", phone: "+447700900000" }, deps);
      const lead = await LeadModel.findOne().lean();
      expect(lead).toMatchObject({ name: "Ayesha Khan", phone: null, level: null, lastMessage: null });
      expect(lead?.utm.source).toBe("first");
      const activity = await LeadActivityModel.findOne({ leadId: lead?._id, type: "resubmitted" }).lean();
      expect(activity?.data).toMatchObject({ phone: "+447700900000", level: "Masters", message: enquiry.message });
    });

    it("never puts an email address in the error when duplicate retries run out", async () => {
      const duplicate = Object.assign(new Error(`E11000 duplicate key { currentEmail: "${enquiry.email}" }`), { code: 11000 });
      const spy = vi.spyOn(LeadModel.db, "transaction").mockRejectedValue(duplicate);
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const outcome = await call(submitLeadDefinition, enquiry, deps);
      const lines = logged.mock.calls.flat().join(" ");
      spy.mockRestore();
      logged.mockRestore();
      expect(!outcome.ok && outcome.status).toBe(500);
      expect(lines).not.toContain(enquiry.email);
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

    it("tells the owner when a lost lead comes back", async () => {
      await addUser("mentor-a", "mentor");
      await call(submitLeadDefinition, enquiry, deps);
      await LeadModel.updateOne({}, { $set: { status: "lost", lostReason: "No reply" } });
      outbox.length = 0;
      advance(DAY_MS + 1000);
      await call(submitLeadDefinition, enquiry, deps);
      expect(outbox.map((m) => m.to)).toContain("mentor-a@staff.example.com");
    });

    it("starts a new lead after 30 days", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      advance(31 * DAY_MS);
      await call(submitLeadDefinition, enquiry, deps);
      expect(await LeadModel.countDocuments({ email: enquiry.email })).toBe(2);
      expect(await LeadModel.countDocuments({ currentEmail: enquiry.email })).toBe(1);
    });
  });

  describe("LEAD-01 assignment and confirmation", () => {
    const submitAs = (email: string) => call(submitLeadDefinition, { ...enquiry, email }, deps);

    it("rotates new leads across active mentors and skips suspended ones", async () => {
      await addUser("mentor-a", "mentor");
      await addUser("mentor-b", "mentor");
      await addUser("mentor-off", "mentor", "suspended");
      for (const name of ["one", "two", "three"]) await submitAs(`${name}@example.com`);
      const owners = (await LeadModel.find().sort({ _id: 1 }).lean()).map((lead) => lead.ownerId);
      expect(new Set(owners)).toEqual(new Set(["mentor-a", "mentor-b"]));
      expect(owners[0]).toBe(owners[2]);
      expect(owners[0]).not.toBe(owners[1]);
    });

    it("splits parallel leads evenly", async () => {
      await addUser("mentor-a", "mentor");
      await addUser("mentor-b", "mentor");
      await Promise.all(Array.from({ length: 10 }, (_, i) => submitAs(`parallel${i}@example.com`)));
      expect(await LeadModel.countDocuments({ ownerId: "mentor-a" })).toBe(5);
      expect(await LeadModel.countDocuments({ ownerId: "mentor-b" })).toBe(5);
    });

    it("leaves the lead unassigned when there are no mentors", async () => {
      await submitAs("nobody-free@example.com");
      expect((await LeadModel.findOne().lean())?.ownerId).toBeNull();
    });

    it("emails the student and the assigned mentor", async () => {
      await addUser("mentor-a", "mentor");
      await submitAs("student@example.com");
      expect(outbox.map((m) => m.to).sort()).toEqual(["mentor-a@staff.example.com", "student@example.com"]);
    });

    it("sends each email address at most one confirmation per 24 hours", async () => {
      await submitAs("repeat@example.com");
      await submitAs("repeat@example.com");
      expect(outbox.filter((m) => m.to === "repeat@example.com")).toHaveLength(1);
      advance(25 * HOUR_MS);
      await submitAs("repeat@example.com");
      expect(outbox.filter((m) => m.to === "repeat@example.com")).toHaveLength(2);
    });

    it("keeps the lead when the email provider fails, and can confirm on the next try", async () => {
      emailControl.failFor.add("fail@example.com");
      expect((await submitAs("fail@example.com")).ok).toBe(true);
      expect(await LeadModel.countDocuments({ email: "fail@example.com" })).toBe(1);
      emailControl.failFor.clear();
      await submitAs("fail@example.com");
      expect(outbox.filter((m) => m.to === "fail@example.com")).toHaveLength(1);
    });
  });

  describe("LEAD-03 staff inbox and status", () => {
    async function twoOwnedLeads() {
      await call(submitLeadDefinition, { ...enquiry, email: "a@example.com" }, deps);
      await call(joinWaitlistDefinition, { name: "Bilal Ahmed", email: "b@example.com", destination: "US", contactConsent: true, marketingConsent: false, turnstileToken: "ok-token" }, deps);
      await LeadModel.updateOne({ email: "a@example.com" }, { $set: { ownerId: "mentor-a" } });
      await LeadModel.updateOne({ email: "b@example.com" }, { $set: { ownerId: "mentor-b" } });
      const mine = await LeadModel.findOne({ email: "a@example.com" }).lean();
      const theirs = await LeadModel.findOne({ email: "b@example.com" }).lean();
      if (!mine || !theirs) throw new Error("setup failed");
      return { mine, theirs };
    }

    it("refuses signed-out callers (401) and students (403)", async () => {
      const out = await call(listLeadsDefinition, {}, deps);
      expect(!out.ok && out.status).toBe(401);
      const student = await call(listLeadsDefinition, {}, deps, as("s1", "student"));
      expect(!student.ok && student.status).toBe(403);
    });

    it("shows Admins every lead and Mentors only their own", async () => {
      await twoOwnedLeads();
      const admin = await call(listLeadsDefinition, {}, deps, as("admin-1", "admin"));
      expect(admin.ok && admin.data.items).toHaveLength(2);
      const mentor = await call(listLeadsDefinition, {}, deps, as("mentor-a", "mentor"));
      expect(mentor.ok && mentor.data.items.map((lead) => lead.email)).toEqual(["a@example.com"]);
    });

    it("a Mentor gets 404 for another Mentor's lead on view and status change", async () => {
      const { theirs } = await twoOwnedLeads();
      const view = await call(getLeadDefinition, { leadId: theirs._id }, deps, as("mentor-a", "mentor"));
      expect(!view.ok && view.status).toBe(404);
      const change = await call(changeLeadStatusDefinition, { leadId: theirs._id, status: "contacted" }, deps, as("mentor-a", "mentor"));
      expect(!change.ok && change.status).toBe(404);
      expect((await LeadModel.findById(theirs._id).lean())?.status).toBe("new");
    });

    it("filters by status and source, and pages with a cursor", async () => {
      await twoOwnedLeads();
      const waitlist = await call(listLeadsDefinition, { source: "waitlist" }, deps, as("admin-1", "admin"));
      expect(waitlist.ok && waitlist.data.items.map((lead) => lead.email)).toEqual(["b@example.com"]);
      const lost = await call(listLeadsDefinition, { status: "lost" }, deps, as("admin-1", "admin"));
      expect(lost.ok && lost.data.items).toHaveLength(0);
      const first = await call(listLeadsDefinition, { limit: "1" }, deps, as("admin-1", "admin"));
      if (!first.ok || !first.data.nextCursor) throw new Error("expected another page");
      const second = await call(listLeadsDefinition, { limit: "1", cursor: first.data.nextCursor }, deps, as("admin-1", "admin"));
      expect(second.ok && second.data.items[0]?.id).not.toBe(first.data.items[0]?.id);
      expect(second.ok && second.data.nextCursor).toBeNull();
    });

    it("marks a lead overdue only while it is still new after 24 hours", async () => {
      const { mine } = await twoOwnedLeads();
      advance(25 * HOUR_MS);
      const view = await call(getLeadDefinition, { leadId: mine._id }, deps, as("mentor-a", "mentor"));
      expect(view.ok && view.data.lead.isOverdue).toBe(true);
    });

    it("moves through the workflow, logging activity, and refuses illegal moves", async () => {
      const { mine } = await twoOwnedLeads();
      const skip = await call(changeLeadStatusDefinition, { leadId: mine._id, status: "converted" }, deps, as("mentor-a", "mentor"));
      expect(!skip.ok && skip.status).toBe(409);
      expect(!skip.ok && skip.error.code).toBe("INVALID_STATE");
      expect((await call(changeLeadStatusDefinition, { leadId: mine._id, status: "contacted" }, deps, as("mentor-a", "mentor"))).ok).toBe(true);
      const activity = await LeadActivityModel.findOne({ leadId: mine._id, type: "status_changed" }).lean();
      expect(activity).toMatchObject({ actorId: "mentor-a", data: { from: "new", to: "contacted" } });
    });

    it("needs a reason to mark a lead lost", async () => {
      const { mine } = await twoOwnedLeads();
      const missing = await call(changeLeadStatusDefinition, { leadId: mine._id, status: "lost" }, deps, as("mentor-a", "mentor"));
      expect(!missing.ok && missing.status).toBe(400);
      expect((await call(changeLeadStatusDefinition, { leadId: mine._id, status: "lost", lostReason: "Chose another agency" }, deps, as("mentor-a", "mentor"))).ok).toBe(true);
      expect((await LeadModel.findById(mine._id).lean())?.lostReason).toBe("Chose another agency");
    });
  });

  describe("LEAD-03 SLA alert job", () => {
    const jobHeaders = { headers: { authorization: "Bearer test-job-secret-that-is-long-enough-000" } };

    it("refuses a wrong or missing secret before any database work", async () => {
      const prepare = vi.fn(async () => undefined);
      const missing = await call(leadSlaJobDefinition, {}, deps, { prepare });
      const wrong = await call(leadSlaJobDefinition, {}, deps, { prepare, headers: { authorization: "Bearer wrong" } });
      expect(!missing.ok && missing.status).toBe(401);
      expect(!wrong.ok && wrong.status).toBe(401);
      expect(prepare).not.toHaveBeenCalled();
    });

    it("refuses every call when no secret is configured", async () => {
      const noSecret = { ...deps, env: { ...deps.env, jobSecret: null } };
      const outcome = await call(leadSlaJobDefinition, {}, noSecret, { headers: { authorization: "Bearer null" } });
      expect(!outcome.ok && outcome.status).toBe(401);
    });

    it("alerts only after 20 hours, and only for leads still new", async () => {
      await addUser("admin-1", "admin");
      await call(submitLeadDefinition, enquiry, deps);
      outbox.length = 0;
      advance(20 * HOUR_MS - 60_000);
      expect(await call(leadSlaJobDefinition, {}, deps, jobHeaders)).toEqual({ ok: true, data: { alerted: 0 } });
      advance(61_000);
      expect(await call(leadSlaJobDefinition, {}, deps, jobHeaders)).toEqual({ ok: true, data: { alerted: 1 } });
      expect(outbox.map((m) => m.to)).toEqual(["admin-1@staff.example.com"]);
      expect(outbox[0]?.text).not.toContain(enquiry.email);
    });

    it("skips leads already contacted", async () => {
      await addUser("admin-1", "admin");
      await call(submitLeadDefinition, enquiry, deps);
      await LeadModel.updateOne({}, { $set: { status: "contacted" } });
      advance(21 * HOUR_MS);
      expect((await runLeadSlaCheck(deps)).alerted).toBe(0);
    });

    it("alerts each lead once, even when runs repeat or overlap", async () => {
      await addUser("admin-1", "admin");
      await call(submitLeadDefinition, enquiry, deps);
      outbox.length = 0;
      advance(21 * HOUR_MS);
      await Promise.all([runLeadSlaCheck(deps), runLeadSlaCheck(deps)]);
      await runLeadSlaCheck(deps);
      expect(outbox).toHaveLength(1);
      expect(await LeadActivityModel.countDocuments({ type: "sla_alert" })).toBe(1);
    });

    it("emails all active Admins and Super Admins, and one failure doesn't stop the rest", async () => {
      await addUser("admin-1", "admin");
      await addUser("owner-1", "super_admin");
      await addUser("admin-off", "admin", "suspended");
      await call(submitLeadDefinition, enquiry, deps);
      outbox.length = 0;
      emailControl.failFor.add("admin-1@staff.example.com");
      advance(21 * HOUR_MS);
      expect((await runLeadSlaCheck(deps)).alerted).toBe(1);
      expect(outbox.map((m) => m.to)).toEqual(["owner-1@staff.example.com"]);
    });

    it("logs a partial alert failure without any address", async () => {
      await addUser("admin-1", "admin");
      await addUser("owner-1", "super_admin");
      await call(submitLeadDefinition, enquiry, deps);
      emailControl.failFor.add("admin-1@staff.example.com");
      advance(21 * HOUR_MS);
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      await runLeadSlaCheck(deps);
      const lines = logged.mock.calls.flat().join(" ");
      logged.mockRestore();
      expect(lines).toContain("lead.sla_alert_partial");
      expect(lines).not.toContain("admin-1@staff.example.com");
    });

    it("tries again next run when no Admin could be emailed", async () => {
      await addUser("admin-1", "admin");
      await call(submitLeadDefinition, enquiry, deps);
      outbox.length = 0;
      emailControl.failFor.add("admin-1@staff.example.com");
      advance(21 * HOUR_MS);
      expect((await runLeadSlaCheck(deps)).alerted).toBe(0);
      emailControl.failFor.clear();
      expect((await runLeadSlaCheck(deps)).alerted).toBe(1);
    });
  });

  describe("LEAD-04 consent and unsubscribe", () => {
    const audienceEmails = async () => {
      const emails: string[] = [];
      for await (const row of marketingAudience()) emails.push(row.email);
      return emails;
    };
    const optedIn = async (email = enquiry.email) => {
      await call(submitLeadDefinition, { ...enquiry, email, marketingConsent: true }, deps);
      const lead = await LeadModel.findOne({ email }).lean();
      if (!lead) throw new Error("setup failed");
      return lead;
    };

    it("stores marketing consent separately, off by default", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      expect(await LeadModel.findOne().lean()).toMatchObject({ contactConsent: true, marketingConsent: false });
      expect(await audienceEmails()).toEqual([]);
    });

    it("unsubscribes immediately with a valid token, safely when repeated, and drops out of the export", async () => {
      const lead = await optedIn();
      expect(await audienceEmails()).toEqual([enquiry.email]);
      const token = unsubscribeToken(lead._id, deps.env);
      expect((await call(unsubscribeLeadDefinition, { token }, deps)).ok).toBe(true);
      expect((await call(unsubscribeLeadDefinition, { token }, deps)).ok).toBe(true);
      expect(await audienceEmails()).toEqual([]);
      expect(await LeadActivityModel.countDocuments({ type: "unsubscribed" })).toBe(1);
    });

    it("doesn't rate-limit one-click unsubscribes from a mail provider's shared IP", async () => {
      const lead = await optedIn();
      const token = unsubscribeToken(lead._id, deps.env);
      const results = [];
      for (let i = 0; i < 35; i += 1) results.push(await call(unsubscribeLeadDefinition, { token }, deps, { ip: "198.51.100.77" }));
      expect(results.every((r) => r.ok)).toBe(true);
    });

    it("builds List-Unsubscribe headers for marketing emails", async () => {
      const lead = await optedIn();
      const headers = marketingEmailHeaders(lead._id, deps.env);
      expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(headers["List-Unsubscribe"]).toContain("/api/v1/leads/unsubscribe?token=");
    });

    it("changes nothing for a tampered token", async () => {
      const lead = await optedIn();
      const token = `${unsubscribeToken(lead._id, deps.env).slice(0, -2)}xx`;
      const outcome = await call(unsubscribeLeadDefinition, { token }, deps);
      expect(!outcome.ok && outcome.status).toBe(400);
      expect((await LeadModel.findById(lead._id).lean())?.marketingConsent).toBe(true);
    });

    it("a resubmission can't turn marketing back on, even as a new lead after 30 days", async () => {
      const lead = await optedIn();
      await call(unsubscribeLeadDefinition, { token: unsubscribeToken(lead._id, deps.env) }, deps);
      await call(submitLeadDefinition, { ...enquiry, marketingConsent: true }, deps);
      expect((await LeadModel.findById(lead._id).lean())?.marketingConsent).toBe(false);
      advance(31 * DAY_MS);
      await call(submitLeadDefinition, { ...enquiry, marketingConsent: true }, deps);
      expect(await LeadModel.countDocuments({ email: enquiry.email })).toBe(2);
      expect(await audienceEmails()).toEqual([]);
    });

    it("includes an unsubscribe link in the confirmation of someone who opted in", async () => {
      await optedIn();
      expect(outbox.find((m) => m.to === enquiry.email)?.text).toContain("/unsubscribe?token=");
    });

    it("makes CSV cells safe from spreadsheet formulas", () => {
      for (const risky of ["=cmd|' /C calc'!A0", "+1+1", "-2", "@SUM(A1)", "\t=1"]) expect(csvCell(risky).replace(/^"/, "").startsWith("'")).toBe(true);
      expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
      expect(csvCell(null)).toBe("");
      // Quoted, so Excel's semicolon list separator can't split out a formula cell.
      expect(csvCell("x;=cmd|' /C calc'!A0")).toBe('"x;=cmd|\' /C calc\'!A0"');
    });

    it("lets only Admins export, and records the export", async () => {
      await optedIn();
      const mentor = await call(exportLeadsDefinition, {}, deps, as("mentor-a", "mentor"));
      expect(!mentor.ok && mentor.status).toBe(403);
      const admin = await call(exportLeadsDefinition, {}, deps, as("admin-1", "admin"));
      expect(admin.ok && admin.data.count).toBe(1);
      expect(admin.ok && admin.data.csv).toContain(enquiry.email);
      expect(admin.ok && admin.data.csv).toContain("/unsubscribe?token=");
      expect(await AuditEntryModel.countDocuments({ action: "lead.exported", "actor.id": "admin-1" })).toBeGreaterThan(0);
    });
  });

  describe("LEAD-05 linking to accounts", () => {
    const meta = { requestId: "lead-05-test", ip: null, userAgent: "vitest" };

    async function pendingStudent(id: string, email: string, status: "pending_verification" | "pending_profile" = "pending_verification") {
      await UserModel.create({
        _id: id,
        name: "Ayesha Khan",
        email,
        emailVerified: status === "pending_profile",
        role: "student",
        status,
        dateOfBirth: status === "pending_profile" ? null : "2000-01-15",
        createdAt: clockState.now,
        updatedAt: clockState.now,
      });
    }
    const tokenFrom = (url: string) => new URL(url).searchParams.get("token") ?? "";

    it("converts the lead when the email is verified, keeping the original source", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await pendingStudent("student-1", enquiry.email);
      expect((await LeadModel.findOne().lean())?.status).toBe("new");
      await consumeVerificationToken(tokenFrom(await issueVerificationLink("student-1", deps)), meta, deps);
      const lead = await LeadModel.findOne().lean();
      expect(lead).toMatchObject({ status: "converted", userId: "student-1" });
      expect(lead?.utm.source).toBe("instagram");
      expect(await LeadActivityModel.countDocuments({ leadId: lead?._id, type: "converted" })).toBe(1);
    });

    it("converts on finishing a Google account", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await pendingStudent("student-2", enquiry.email, "pending_profile");
      const outcome = await call(
        finishAccountDefinition,
        { name: "Ayesha Khan", dateOfBirth: "2000-01-15", countryCode: "PK", acceptTerms: true },
        deps,
        { headers: { "x-test-user": "student-2", "x-test-role": "student", "x-test-status": "pending_profile" } },
      );
      expect(outcome.ok).toBe(true);
      expect(await LeadModel.findOne().lean()).toMatchObject({ status: "converted", userId: "student-2" });
    });

    it("leaves a lost lead alone", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await LeadModel.updateOne({}, { $set: { status: "lost", lostReason: "No reply" } });
      await pendingStudent("student-3", enquiry.email);
      await consumeVerificationToken(tokenFrom(await issueVerificationLink("student-3", deps)), meta, deps);
      expect((await LeadModel.findOne().lean())?.status).toBe("lost");
    });

    it("a lead failure never blocks verifying the account", async () => {
      await call(submitLeadDefinition, enquiry, deps);
      await pendingStudent("student-4", enquiry.email);
      const url = await issueVerificationLink("student-4", deps);
      const spy = vi.spyOn(LeadModel, "findOneAndUpdate").mockImplementationOnce(() => {
        throw new Error("database hiccup");
      });
      await expect(consumeVerificationToken(tokenFrom(url), meta, deps)).resolves.toEqual({ status: "active" });
      spy.mockRestore();
      expect((await UserModel.findById("student-4").lean())?.status).toBe("active");
    });
  });
});
