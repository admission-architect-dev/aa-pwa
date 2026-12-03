/**
 * Test data for checking the student portal in the dev database ONLY (aa_dev).
 * Adds two made-up universities with four courses, three applications and one internship
 * enrolment for one student. With --mentor, also links that student to the mentor through a
 * booking today, and adds one new enquiry owned by the mentor and one shared document waiting
 * for review (no file behind it: downloading it says it can't be downloaded).
 * Every record is marked "seed-dev-portal", so running it again replaces the earlier test data
 * instead of adding more. Refuses any database but aa_dev.
 *
 *   node --env-file=.env.local scripts/seed-dev-portal.mts --student someone@example.com [--mentor mentor@example.com]
 */
import { randomUUID } from "node:crypto";

import mongoose from "mongoose";

const DEV_DATABASE = "aa_dev";
const MARK = "seed-dev-portal";
const DAY = 24 * 60 * 60 * 1000;

function emailArg(flag: string): string {
  const index = process.argv.indexOf(flag);
  return index > -1 ? (process.argv[index + 1]?.trim().toLowerCase() ?? "") : "";
}

function studentEmail(): string {
  const email = emailArg("--student");
  if (!email || !email.includes("@")) throw new Error("Give the test student's email: --student someone@example.com");
  return email;
}

/** Optional: the mentor to link the student to. */
function mentorEmail(): string | null {
  if (!process.argv.includes("--mentor")) return null;
  const email = emailArg("--mentor");
  if (!email.includes("@")) throw new Error("Give the test mentor's email: --mentor mentor@example.com");
  return email;
}

const ymd = (date: Date) => date.toISOString().slice(0, 10);

async function main() {
  const email = studentEmail();
  const mentorAddress = mentorEmail();
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI isn't set.");
  const dbName = process.env.MONGODB_DB?.trim();
  await mongoose.connect(uri, dbName ? { dbName } : {});
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error("No database connection.");
    if (db.databaseName !== DEV_DATABASE) throw new Error(`Refusing to run on "${db.databaseName}". This script only writes to ${DEV_DATABASE}.`);
    // The app's ids are UUID strings, not ObjectIds.
    const col = (name: string) => db.collection<{ _id: string } & Record<string, unknown>>(name);

    const student = await db.collection<{ _id: string; email: string; role: string }>("users").findOne({ email });
    if (!student) throw new Error(`No user with that email in ${DEV_DATABASE}.`);
    if (student.role !== "student") throw new Error(`That account is a ${student.role}, not a student.`);
    const mentor = mentorAddress ? await db.collection<{ _id: string; email: string; role: string }>("users").findOne({ email: mentorAddress }) : null;
    if (mentorAddress && !mentor) throw new Error(`No user with the mentor's email in ${DEV_DATABASE}.`);
    if (mentor && mentor.role !== "mentor") throw new Error(`That account is a ${mentor.role}, not a mentor.`);

    const now = new Date();
    const studentId = student._id;

    // Remove earlier seed data first (marked records only).
    await db.collection("courses").deleteMany({ updatedBy: MARK });
    await db.collection("universities").deleteMany({ updatedBy: MARK });
    await db.collection("applications").deleteMany({ createdBy: MARK });
    const oldOrgs = await db.collection<{ _id: string }>("partnerOrgs").find({ registrationNumber: MARK }).toArray();
    const oldOrgIds = oldOrgs.map((org) => org._id);
    await db.collection("enrolments").deleteMany({ orgId: { $in: oldOrgIds } });
    await db.collection("programmes").deleteMany({ orgId: { $in: oldOrgIds } });
    await db.collection("partnerOrgs").deleteMany({ registrationNumber: MARK });
    await db.collection("bookings").deleteMany({ idempotencyKey: { $regex: `^${MARK}:` } });
    await db.collection("leads").deleteMany({ "utm.campaign": MARK });
    const oldVersions = await db.collection<{ documentId: string }>("documentVersions").find({ uploadedBy: MARK }).toArray();
    await db.collection("documents").deleteMany({ _id: { $in: oldVersions.map((version) => version.documentId) } } as never);
    await db.collection("documentVersions").deleteMany({ uploadedBy: MARK });

    // Finder: two made-up universities (example.ac.uk addresses) and four courses.
    const universities = [
      { _id: randomUUID(), name: "Northgate University (test)", city: "London", website: "https://northgate.example.ac.uk" },
      { _id: randomUUID(), name: "Harbourside University (test)", city: "Manchester", website: "https://harbourside.example.ac.uk" },
    ];
    await col("universities").insertMany(
      universities.map((university) => ({ ...university, country: "GB", rankings: [], internal: { notes: "", pathwayProvider: null, commissionPercent: null, partner: false }, active: true, createdAt: now, updatedAt: now, updatedBy: MARK })),
    );
    const course = (university: (typeof universities)[number], name: string, level: string, subject: string, months: number, fee: number, ielts: number, minPercent: number) => ({
      _id: randomUUID(),
      universityId: university._id,
      universityName: university.name,
      country: "GB",
      city: university.city,
      name,
      level,
      subject,
      durationMonths: months,
      intakes: [9, 1],
      tuition: { amountMinor: fee * 100, currency: "GBP", academicYear: "2027/28", sourceUrl: `${university.website}/fees`, verifiedOn: now },
      english: { ielts, note: "" },
      academic: { minPercent, note: "" },
      deadline: ymd(new Date(now.getTime() + 60 * DAY)),
      courseUrl: `${university.website}/courses/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      internalNotes: "",
      active: true,
      createdAt: now,
      updatedAt: now,
      updatedBy: MARK,
    });
    const courses = [
      course(universities[0]!, "MSc Data Science", "masters", "computer-science", 12, 24000, 6.5, 60),
      course(universities[0]!, "MSc Artificial Intelligence", "masters", "computer-science", 12, 27000, 7, 70),
      course(universities[1]!, "MSc Business Analytics", "masters", "business", 12, 21000, 6.5, 55),
      course(universities[1]!, "BSc Computer Science", "bachelors", "computer-science", 36, 19000, 6, 65),
    ];
    await col("courses").insertMany(courses);

    // Applications: one submitted (waiting for the university), one with a conditional offer,
    // and one being prepared with a deadline in 9 days (shows on the mentor's dashboard).
    // Document types live in the database once an admin edits them; until then the app uses the
    // defaults in src/features/document-vault/catalogue.ts, so fall back to three of those.
    const stored = await db.collection<{ key: string; title: string }>("documentTypes").find({}, { projection: { key: 1, title: 1 } }).limit(3).toArray();
    const types = stored.length > 0 ? stored : [{ key: "passport", title: "Passport" }, { key: "national-id", title: "National ID" }, { key: "proof-of-address", title: "Proof of Address" }];
    const checklist = types.map((type) => ({ typeKey: type.key, slot: 1, title: type.title, approvedBy: null, approvedAt: null }));
    const application = (status: string, offset: number, chosen: (typeof courses)[number], extraHistory: { status: string; at: Date; by: string }[]) => {
      const deadline = new Date(now.getTime() + offset * DAY);
      return {
        _id: randomUUID(),
        studentId,
        universityName: chosen.universityName,
        courseName: chosen.name,
        courseId: chosen._id,
        country: "GB",
        intake: { month: 9, year: now.getUTCFullYear() + 1 },
        route: "direct",
        deadline: ymd(deadline),
        deadlineAt: deadline,
        deadlineFlagged: false,
        status,
        history: [{ status: "planning", at: new Date(now.getTime() - 20 * DAY), by: studentId }, ...extraHistory],
        feePaid: null,
        decisionNote: "",
        checklist,
        remindersSent: [],
        createdBy: MARK,
        createdAt: new Date(now.getTime() - 20 * DAY),
        updatedAt: now,
      };
    };
    await col("applications").insertMany([
      application("submitted", 30, courses[0]!, [{ status: "submitted", at: new Date(now.getTime() - 5 * DAY), by: studentId }]),
      application("offer_conditional", 45, courses[2]!, [
        { status: "submitted", at: new Date(now.getTime() - 12 * DAY), by: studentId },
        { status: "offer_conditional", at: new Date(now.getTime() - 2 * DAY), by: studentId },
      ]),
      application("ready", 9, courses[1]!, [{ status: "ready", at: new Date(now.getTime() - 1 * DAY), by: studentId }]),
    ]);

    // Internship: a made-up partner, a programme that started a week ago, and an active enrolment.
    const orgId = randomUUID();
    await col("partnerOrgs").insertOne({
      _id: orgId,
      legalName: "Brightpath Labs (test)",
      website: "https://brightpath.example.com",
      registrationNumber: MARK,
      country: "GB",
      contactName: "Test Contact",
      contactEmail: "contact@brightpath.example.com",
      memberIds: [],
      status: "approved",
      domainOverrideReason: null,
      agreement: null,
      safeguarding: [],
      history: [{ status: "approved", at: now, by: MARK }],
      createdAt: now,
      updatedAt: now,
    });
    const start = new Date(now.getTime() - 7 * DAY);
    const task = (key: string, title: string, week: number, deliverable: string) => ({
      key,
      title,
      description: "Test task for checking the portal layout.",
      dueDate: ymd(new Date(start.getTime() + week * 7 * DAY)),
      deliverable,
      rubric: "",
      required: true,
    });
    const programmeId = randomUUID();
    await col("programmes").insertOne({
      _id: programmeId,
      orgId,
      title: "Marketing research internship (test)",
      field: "marketing",
      description: "Test programme for checking the portal layout.",
      outcomes: ["Market research brief", "Social media plan"],
      eligibility: { minAge: null, levels: [], skills: [] },
      weeklyHours: 8,
      durationWeeks: 4,
      seats: 5,
      seatsTaken: 1,
      startDate: ymd(start),
      deadline: ymd(new Date(start.getTime() - 7 * DAY)),
      fee: null,
      attendancePercent: 80,
      milestones: [
        { key: "w1", title: "Week 1", week: 1, tasks: [task("w1-brief", "Market research brief", 1, "file")] },
        { key: "w2", title: "Week 2", week: 2, tasks: [task("w2-plan", "Social media plan", 2, "file")] },
        { key: "w3", title: "Week 3", week: 3, tasks: [task("w3-draft", "Campaign draft", 3, "link")] },
      ],
      screeningQuestions: [],
      supervisorIds: [],
      status: "in_progress",
      history: [{ status: "in_progress", at: start, by: MARK }],
      ratingCount: 0,
      ratingTotal: 0,
      createdBy: MARK,
      createdAt: now,
      updatedAt: now,
    });
    const enrolmentId = randomUUID();
    await col("enrolments").insertOne({
      _id: enrolmentId,
      programmeId,
      orgId,
      studentId,
      status: "active",
      statusReason: null,
      evaluation: null,
      atRisk: false,
      atRiskAlertedAt: null,
      internRating: null,
      history: [{ status: "active", at: start, by: MARK }],
      createdAt: start,
      updatedAt: now,
    });

    console.log(`Seeded ${DEV_DATABASE}: 2 universities, ${courses.length} courses, 3 applications, 1 internship enrolment (/internships/enrolments/${enrolmentId}).`);

    if (mentor) {
      // A confirmed booking today (Pakistan time) links the student to the mentor.
      const QUARTER = 15 * 60 * 1000;
      const karachiMidnight = Date.parse(`${now.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" })}T00:00:00+05:00`);
      let startAt = new Date(Math.ceil((now.getTime() + 60 * 60 * 1000) / QUARTER) * QUARTER);
      if (startAt.getTime() + 60 * 60 * 1000 > karachiMidnight + DAY) startAt = new Date(Math.floor((now.getTime() - 2 * 60 * 60 * 1000) / QUARTER) * QUARTER);
      const endAt = new Date(startAt.getTime() + 45 * 60 * 1000);
      const sessionType = await db.collection<{ _id: string; name: string }>("sessionTypes").findOne({ active: true });
      const bookingId = randomUUID();
      await col("bookings").insertOne({
        _id: bookingId,
        mentorId: mentor._id,
        studentId,
        bookedBy: studentId,
        sessionTypeId: sessionType?._id ?? MARK,
        sessionName: sessionType?.name ?? "Personal statement review (test)",
        startAt,
        endAt,
        blockStart: startAt,
        blockEnd: endAt,
        status: "confirmed",
        paidWith: "free",
        orderId: null,
        entitlementId: null,
        holdExpiresAt: null,
        meetingUrl: null,
        reschedules: 0,
        idempotencyKey: `${MARK}:${randomUUID()}`,
        cancelledBy: null,
        cancelledAt: null,
        reminder24SentAt: null,
        reminder1SentAt: null,
        rating: null,
        ratingComment: null,
        createdAt: now,
        updatedAt: now,
      });

      // A new enquiry owned by the mentor, due for a reply in 6 hours.
      await col("leads").insertOne({
        _id: randomUUID(),
        name: "Test Enquirer",
        email: "test-enquirer@example.com",
        currentEmail: null,
        phone: null,
        source: "ielts_sample",
        destination: "UK",
        level: "Masters",
        lastMessage: "Test enquiry for checking the mentor dashboard.",
        contactConsent: true,
        marketingConsent: false,
        marketingConsentUpdatedAt: now,
        marketingOptedOutAt: null,
        utm: { source: null, medium: null, campaign: MARK },
        status: "new",
        lostReason: null,
        ownerId: mentor._id,
        userId: null,
        slaDueAt: new Date(now.getTime() + 6 * 60 * 60 * 1000),
        slaAlertedAt: null,
        confirmationSentAt: null,
        lastSubmittedAt: now,
        submissionCount: 1,
        createdAt: now,
        updatedAt: now,
      });

      // One shared document waiting for review, in a slot the student hasn't used.
      const existing = await db.collection<{ typeKey: string; slot: number }>("documents").find({ ownerId: studentId }).toArray();
      const typeKey = ["predicted-grades", "college-documents", "birth-certificate"].find((key) => !existing.some((document) => document.typeKey === key && document.slot === 1));
      if (typeKey) {
        const documentId = randomUUID();
        await col("documents").insertOne({ _id: documentId, ownerId: studentId, typeKey, slot: 1, latestVersion: 1, review: "pending", reviewNote: null, reviewedBy: null, sharedWithMentors: true, createdAt: now, updatedAt: now });
        await col("documentVersions").insertOne({
          _id: randomUUID(),
          documentId,
          ownerId: studentId,
          version: 1,
          fileId: null,
          size: 0,
          extension: "pdf",
          mime: "application/pdf",
          originalName: "test-document.pdf",
          scanStatus: "clean",
          scanReason: null,
          uploadedBy: MARK,
          createdAt: now,
        });
      }
      console.log(`Linked to the mentor: 1 booking today (/mentor/bookings/${bookingId}), 1 new enquiry, ${typeKey ? "1 document to review" : "no document (all test slots used)"}.`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
