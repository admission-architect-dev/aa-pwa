/**
 * Development only: give an existing account a role (default admin) so the
 * team can test Admin screens and the two-step login (RBAC-04) without editing
 * the database by hand.
 *
 *   pnpm make-admin you@example.com
 *   pnpm make-admin you@example.com --role super_admin
 *   pnpm make-admin you@example.com --role student        (undo)
 *   pnpm make-admin you@example.com --reset-two-step      (set up two-step again)
 *   pnpm make-admin you@example.com --role mentor --allow-staging   (staging test accounts)
 *
 * It refuses to run unless the database is `aa_dev` and APP_ENV isn't staging
 * or production. With --allow-staging it may also run on `aa_staging` (APP_ENV
 * staging), to set up test accounts there. It always refuses production: the
 * `aa_production` database, any database whose name has "prod" in it, or
 * APP_ENV production, whatever the options. Real role changes need the Super
 * Admin screen (RBAC, later).
 * It never prints the database link.
 *
 * Self-contained on purpose (plain Node runs it, without the app's "@/" paths).
 * tests/integration/make-admin.test.ts checks the role list matches the app's.
 */
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

import mongoose, { type mongo } from "mongoose";

export const ASSIGNABLE_ROLES = ["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"] as const;
type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type MakeAdminInput = { email: string; role: AssignableRole; resetTwoStep: boolean; allowStaging: boolean };

const DEV_DATABASE = "aa_dev";
const STAGING_DATABASE = "aa_staging";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reads the command-line words after the script name. Throws a readable Error on bad input. */
export function parseArgs(args: readonly string[]): MakeAdminInput {
  let email: string | undefined;
  let role: string = "admin";
  let resetTwoStep = false;
  let allowStaging = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!.trim();
    if (arg === "--role") role = (args[++i] ?? "").trim();
    else if (arg === "--reset-two-step") resetTwoStep = true;
    else if (arg === "--allow-staging") allowStaging = true;
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}. Use --role <role>, --reset-two-step or --allow-staging.`);
    else if (email === undefined) email = arg.toLowerCase();
    else throw new Error("Give one email only.");
  }
  if (!email || !EMAIL.test(email) || email.length > 254) throw new Error("Give the account's email, for example: pnpm make-admin you@example.com");
  if (!(ASSIGNABLE_ROLES as readonly string[]).includes(role)) throw new Error(`Unknown role "${role}". Use one of: ${ASSIGNABLE_ROLES.join(", ")}.`);
  return { email, role: role as AssignableRole, resetTwoStep, allowStaging };
}

/**
 * Refuses anything but the development database, or `aa_staging` when `allowStaging` is set.
 * Production is refused first and unconditionally (database name or APP_ENV).
 */
export function checkDevTarget(databaseName: string, env: Record<string, string | undefined>, allowStaging = false): void {
  const appEnv = (env.APP_ENV ?? "").trim().toLowerCase();
  if (appEnv === "production" || /prod/i.test(databaseName)) {
    throw new Error(`Refusing to run: this is production (database "${databaseName}"${appEnv ? `, APP_ENV ${appEnv}` : ""}). Production roles change in the app only.`);
  }
  if (appEnv === "staging" && !allowStaging) throw new Error("Refusing to run: APP_ENV is staging. Add --allow-staging to set up staging test accounts.");
  const allowed = allowStaging ? [DEV_DATABASE, STAGING_DATABASE] : [DEV_DATABASE];
  if (!allowed.includes(databaseName)) {
    throw new Error(`Refusing to run: the database is "${databaseName}", not ${allowed.map((name) => `"${name}"`).join(" or ")}. Put /${DEV_DATABASE} in MONGODB_URI in .env.local${allowStaging ? "" : " (or add --allow-staging for aa_staging)"}.`);
  }
}

export type MakeAdminResult = { userId: string; before: string; after: AssignableRole; sessionsEnded: number; twoStepReset: boolean };

/**
 * Sets the role, ends that user's sessions (so the next login applies the new
 * role, including the two-step set-up for admins) and writes an audit entry.
 * The email is a plain string compared for equality, never an operator.
 */
export async function setRole(db: mongo.Db, input: Pick<MakeAdminInput, "email" | "role" | "resetTwoStep">, now: Date): Promise<MakeAdminResult> {
  const users = db.collection<{ _id: string; email: string; role: string }>("users");
  const user = await users.findOne({ email: String(input.email) }, { projection: { _id: 1, role: 1 } });
  if (!user) throw new Error("No account has that email. Sign up in the app first, then run this again.");

  await users.updateOne({ _id: user._id }, { $set: { role: input.role, updatedAt: now } });
  const ended = await db.collection<{ userId: string }>("sessions").deleteMany({ userId: user._id });
  let twoStepReset = false;
  if (input.resetTwoStep) {
    const removed = await db.collection<{ _id: string }>("mfaFactors").deleteOne({ _id: user._id });
    twoStepReset = removed.deletedCount > 0;
  }
  await db.collection<{ _id: string } & Record<string, unknown>>("auditLog").insertOne({
    _id: randomUUID(),
    actor: { type: "system", job: "make-admin" },
    action: "user.role_changed",
    targetType: "user",
    targetId: user._id,
    ip: null,
    userAgent: null,
    requestId: null,
    before: { role: user.role },
    after: { role: input.role, twoStepReset },
    createdAt: now,
  });
  return { userId: user._id, before: user.role, after: input.role, sessionsEnded: ended.deletedCount, twoStepReset };
}

async function main(): Promise<void> {
  const input = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI isn't set in .env.local.");
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15_000 }).asPromise();
  try {
    const db = connection.db;
    if (!db) throw new Error("Couldn't open the database.");
    checkDevTarget(db.databaseName, process.env, input.allowStaging);
    const result = await setRole(db, input, new Date());
    console.log(`Done: ${input.email} is now ${result.after} (was ${result.before}).`);
    console.log(`Signed out of ${result.sessionsEnded} device(s). Log in again to use the new role.`);
    if (result.after === "admin" || result.after === "super_admin" || result.after === "content_editor") console.log("The next login asks for the two-step set-up (authenticator app) if it isn't set up yet.");
    if (input.resetTwoStep) console.log(result.twoStepReset ? "Two-step set-up removed: the next login sets it up again." : "There was no two-step set-up to remove.");
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    // Show the message only: driver errors can carry connection details.
    console.error(error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "<link hidden>") : "Failed.");
    process.exit(1);
  });
}
