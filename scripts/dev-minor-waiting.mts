/**
 * Development only: put a student into the under-18 "waiting for a parent" state
 * (AUTH-08) so the team can test those screens, using the same fields the real
 * sign-up and guardian flow write:
 *
 *   users.dateOfBirth         "YYYY-MM-DD" (as sign-up stores it), set so they are --age (default 16);
 *                             kept as it is if it already gives that age
 *   users.status              "pending_guardian_consent" (what email confirmation sets for under-18s)
 *   guardianInvites           a live invite to the guardian's email, token stored only as a SHA-256
 *                             hash, 7-day expiry; older unused invites are marked used, as "send again" does
 *
 *   pnpm dev-minor-waiting student@example.com --guardian parent@example.com
 *   pnpm dev-minor-waiting student@example.com --guardian parent@example.com --age 15
 *   pnpm dev-minor-waiting student@example.com --guardian parent@example.com --check   (read only)
 *
 * A waiting student has no accepted guardian link (the link is written only when the
 * parent approves), so if one exists between the two accounts it is set to "revoked".
 *
 * It refuses to run unless the database is `aa_dev` and APP_ENV isn't staging or
 * production (same check as make-admin). It never prints the database link.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

import mongoose, { type mongo } from "mongoose";

const DEV_DATABASE = "aa_dev";

/** Refuses anything but the development database (the same check as make-admin; self-contained so plain Node runs it). */
export function checkDevTarget(databaseName: string, env: Record<string, string | undefined>): void {
  const appEnv = (env.APP_ENV ?? "").trim().toLowerCase();
  if (appEnv === "production" || appEnv === "staging") throw new Error(`Refusing to run: APP_ENV is ${appEnv}. This command is for development only.`);
  if (databaseName !== DEV_DATABASE) throw new Error(`Refusing to run: the database is "${databaseName}", not "${DEV_DATABASE}".`);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const ADULT_AGE = 18;
const MIN_AGE = 13;

export type MinorWaitingInput = { studentEmail: string; guardianEmail: string; age: number; check: boolean };

export function parseArgs(args: readonly string[]): MinorWaitingInput {
  let studentEmail: string | undefined;
  let guardianEmail: string | undefined;
  let age = 16;
  let check = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!.trim();
    if (arg === "--guardian") guardianEmail = (args[++i] ?? "").trim().toLowerCase();
    else if (arg === "--age") age = Number(args[++i]);
    else if (arg === "--check") check = true;
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}. Use --guardian <email>, --age <n> or --check.`);
    else if (studentEmail === undefined) studentEmail = arg.toLowerCase();
    else throw new Error("Give one student email only.");
  }
  const usage = "Usage: pnpm dev-minor-waiting student@example.com --guardian parent@example.com [--age 16]";
  if (!studentEmail || !EMAIL.test(studentEmail)) throw new Error(usage);
  if (!guardianEmail || !EMAIL.test(guardianEmail)) throw new Error(usage);
  if (studentEmail === guardianEmail) throw new Error("The student and the guardian must be different accounts.");
  if (!Number.isInteger(age) || age < MIN_AGE || age >= ADULT_AGE) throw new Error(`--age must be a whole number from ${MIN_AGE} to ${ADULT_AGE - 1}.`);
  return { studentEmail, guardianEmail, age, check };
}

/** Today in Pakistan time as YYYY-MM-DD parts. */
function todayParts(now: Date): { y: number; m: number; d: number } {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** A date of birth that makes someone exactly `age` today, about half-way to their next birthday. */
export function dateOfBirthForAge(age: number, now: Date): string {
  const { y, m, d } = todayParts(now);
  const birth = new Date(Date.UTC(y - age, m - 1, d));
  birth.setUTCDate(birth.getUTCDate() - 180);
  return birth.toISOString().slice(0, 10);
}

/** Age on `now` (Pakistan date) for a YYYY-MM-DD date of birth. */
export function ageOn(dateOfBirth: string, now: Date): number {
  const [by, bm, bd] = dateOfBirth.split("-").map(Number);
  const { y, m, d } = todayParts(now);
  return y - by! - (m < bm! || (m === bm && d < bd!) ? 1 : 0);
}

type UserDoc = { _id: string; email: string; role: string; status: string; dateOfBirth: string | null; emailVerified?: boolean };

export type MinorWaitingResult = { studentId: string; dateOfBirth: string; statusBefore: string; invitesReplaced: number; linksRevoked: number; token: string; expiresAt: Date };

async function findPair(db: mongo.Db, input: MinorWaitingInput) {
  const users = db.collection<UserDoc>("users");
  const projection = { _id: 1, email: 1, role: 1, status: 1, dateOfBirth: 1, emailVerified: 1 };
  const student = await users.findOne({ email: String(input.studentEmail) }, { projection });
  const guardian = await users.findOne({ email: String(input.guardianEmail) }, { projection });
  if (!student) throw new Error("No account has the student's email.");
  if (!guardian) throw new Error("No account has the guardian's email.");
  if (student.role !== "student") throw new Error(`The first account is a ${student.role}, not a student.`);
  if (guardian.role !== "parent") throw new Error(`The guardian account is a ${guardian.role}, not a parent.`);
  if (student.emailVerified === false) throw new Error("The student hasn't confirmed their email yet; the waiting state comes after that.");
  return { student, guardian };
}

export async function describe(db: mongo.Db, input: MinorWaitingInput, now: Date): Promise<string[]> {
  const { student, guardian } = await findPair(db, input);
  const links = await db.collection("guardianLinks").find({ studentId: student._id }, { projection: { guardianId: 1, status: 1 } }).toArray();
  const invites = await db.collection("guardianInvites").find({ studentId: student._id, usedAt: null, expiresAt: { $gt: now } }, { projection: { guardianEmail: 1, expiresAt: 1 } }).toArray();
  return [
    `Student: ${student.email} · status ${student.status} · date of birth ${student.dateOfBirth ?? "not set"}${student.dateOfBirth ? ` (age ${ageOn(student.dateOfBirth, now)})` : ""}`,
    `Guardian: ${guardian.email} · ${guardian.role} · ${guardian.status}`,
    `Guardian links for the student: ${links.length ? links.map((l) => `${l.guardianId === guardian._id ? "this guardian" : "another guardian"} (${l.status})`).join(", ") : "none"}`,
    `Live invites: ${invites.length ? invites.map((i) => `${i.guardianEmail} until ${(i.expiresAt as Date).toISOString().slice(0, 10)}`).join(", ") : "none"}`,
  ];
}

export async function setWaiting(db: mongo.Db, input: MinorWaitingInput, now: Date): Promise<MinorWaitingResult> {
  const { student, guardian } = await findPair(db, input);
  // Keep a date of birth that already gives the requested age.
  const dateOfBirth = student.dateOfBirth && ageOn(student.dateOfBirth, now) === input.age ? student.dateOfBirth : dateOfBirthForAge(input.age, now);

  await db.collection<UserDoc>("users").updateOne({ _id: student._id }, { $set: { dateOfBirth, status: "pending_guardian_consent", updatedAt: now } });
  // A waiting student has no accepted link with this guardian.
  const revoked = await db.collection("guardianLinks").updateMany({ guardianId: guardian._id, studentId: student._id, status: "accepted" }, { $set: { status: "revoked", updatedAt: now } });
  // Only the newest invite works (as in guardian.invite).
  const replaced = await db.collection("guardianInvites").updateMany({ studentId: student._id, usedAt: null }, { $set: { usedAt: now } });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
  await db.collection<{ _id: string } & Record<string, unknown>>("guardianInvites").insertOne({
    _id: randomUUID(),
    studentId: student._id,
    guardianEmail: guardian.email,
    tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
    expiresAt,
    usedAt: null,
    createdAt: now,
  });
  await db.collection<{ _id: string } & Record<string, unknown>>("auditLog").insertOne({
    _id: randomUUID(),
    actor: { type: "system", job: "dev-minor-waiting" },
    action: "user.status_changed",
    targetType: "user",
    targetId: student._id,
    ip: null,
    userAgent: null,
    requestId: null,
    before: { status: student.status, dateOfBirthSet: Boolean(student.dateOfBirth) },
    after: { status: "pending_guardian_consent", age: input.age, guardianInvited: true, linksRevoked: revoked.modifiedCount },
    createdAt: now,
  });
  return { studentId: student._id, dateOfBirth, statusBefore: student.status, invitesReplaced: replaced.modifiedCount, linksRevoked: revoked.modifiedCount, token, expiresAt };
}

async function main(): Promise<void> {
  const input = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI isn't set in .env.local.");
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15_000 }).asPromise();
  try {
    const db = connection.db;
    if (!db) throw new Error("Couldn't open the database.");
    checkDevTarget(db.databaseName, process.env);
    const now = new Date();
    if (input.check) {
      for (const line of await describe(db, input, now)) console.log(line);
      return;
    }
    const result = await setWaiting(db, input, now);
    console.log(`Done: ${input.studentEmail} is now ${input.age} (date of birth ${result.dateOfBirth}) and waiting for a parent (was ${result.statusBefore}).`);
    console.log(`Invite to ${input.guardianEmail} until ${result.expiresAt.toISOString().slice(0, 10)}. Older invites replaced: ${result.invitesReplaced}. Accepted links revoked: ${result.linksRevoked}.`);
    const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    console.log(`Guardian's approval link (dev only, works once): ${appUrl}/guardian-consent?token=${result.token}`);
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "<link hidden>") : "Failed.");
    process.exit(1);
  });
}
