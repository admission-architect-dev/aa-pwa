import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { COURSE_COLUMNS, COURSE_EXAMPLE, UNIVERSITY_COLUMNS, UNIVERSITY_EXAMPLE } from "@/features/university-finder/constants/catalogue-import.constants";
import { type CellValue, writeXlsx } from "@/lib/files/xlsx";

import { loginProblem, parseArgs, runCatalogue } from "../../scripts/catalogue.mjs";
import { TEST_REPL_SET } from "../helpers/test-db";

/**
 * R146: the laptop catalogue script, run as the same restricted database user the owner creates in
 * Atlas (find/insert/update on courses and universities, insert on auditLog, nothing else).
 */

const DB = "aa_laptop";
const ROOT = { user: "root-user", password: "root-test-only" };
const IRTAZA = { user: "irtaza-catalogue", password: "catalogue-test-only" };

type Row = Record<string, CellValue>;
type Doc = Record<string, unknown> & { _id: string };
const UNI_HEADERS = UNIVERSITY_COLUMNS.map((column) => column.header);
const COURSE_HEADERS = COURSE_COLUMNS.map((column) => column.header);
const uni = (extra: Row = {}): Row => ({ ...UNIVERSITY_EXAMPLE, Active: true, ...extra });
const course = (extra: Row = {}): Row => ({ ...COURSE_EXAMPLE, Active: true, ...extra });
function workbook(universities: Row[], courses: Row[]): Uint8Array {
  return writeXlsx([
    { name: "Universities", header: true, rows: [UNI_HEADERS, ...universities.map((row) => UNI_HEADERS.map((header) => row[header] ?? null))] },
    { name: "Courses", header: true, rows: [COURSE_HEADERS, ...courses.map((row) => COURSE_HEADERS.map((header) => row[header] ?? null))] },
  ]);
}

describe("parseArgs", () => {
  it("reads the three commands", () => {
    expect(parseArgs(["import", "C:/files/UK list.xlsx"])).toEqual({ kind: "import", file: "C:/files/UK list.xlsx" });
    expect(parseArgs(["show", "gb"])).toEqual({ kind: "visibility", selection: { country: "GB", level: null, active: true } });
    expect(parseArgs(["hide", "AU", "--level", "masters"])).toEqual({ kind: "visibility", selection: { country: "AU", level: "masters", active: false } });
  });

  it("refuses anything else, so a typo never becomes a different change", () => {
    for (const args of [[], ["import"], ["import", "list.csv"], ["import", "a.xlsx", "b.xlsx"], ["show"], ["show", "Britain"], ["show", "GB", "--level"], ["show", "GB", "--level", "phdd"], ["show", "GB", "masters"], ["delete", "GB"]]) {
      expect(() => parseArgs(args), args.join(" ")).toThrow();
    }
  });
});

describe("loginProblem", () => {
  const on = (collection: string, actions: string[], db = DB) => ({ resource: { db, collection }, actions });
  const catalogueOnly = [on("courses", ["find", "insert", "update"]), on("universities", ["find", "insert", "update"]), on("auditLog", ["insert"])];

  it("accepts the catalogue-only login", () => expect(loginProblem(catalogueOnly, DB)).toBeNull());

  it("refuses a login that can do more", () => {
    const tooMuch = [on("users", ["find"]), on("", ["find", "update"]), on("", ["find"], ""), on("courses", ["remove"]), on("auditLog", ["update"]), on("payments", ["insert"], "another_db"), { resource: { anyResource: true }, actions: ["anyAction"] }];
    for (const extra of tooMuch) expect(loginProblem([...catalogueOnly, extra], DB), JSON.stringify(extra)).toMatch(/can do more than the catalogue/);
  });

  it("refuses a login that can do too little, before anything is written", () => {
    expect(loginProblem(catalogueOnly.slice(0, 2), DB)).toMatch(/auditLog/);
    expect(loginProblem([], DB)).toMatch(/courses/);
  });
});

describe("laptop catalogue script with the restricted login", () => {
  let replSet: MongoMemoryReplSet;
  let root: mongoose.Connection;
  let dir: string;
  let link: string;
  const printed: string[] = [];
  const asked: string[] = [];
  const now = () => new Date("2026-12-19T09:00:00Z");
  const linkFor = (who: { user: string; password: string }, db = DB) => {
    const url = new URL(replSet.getUri(db));
    url.username = who.user;
    url.password = who.password;
    if (who === ROOT) url.searchParams.set("authSource", "admin");
    return url.toString();
  };
  const docs = (name: string) => root.collection<Doc>(name);
  const save = (name: string, bytes: Uint8Array) => {
    const path = join(dir, name);
    writeFileSync(path, bytes);
    return path;
  };
  /** Runs a command and gives `answer` at the confirmation question. */
  const run = (args: string[], answer: string, uri = link) => {
    printed.length = 0;
    asked.length = 0;
    return runCatalogue(parseArgs(args), {
      uri,
      now,
      pauseMs: 0,
      print: (line) => void printed.push(line),
      ask: async (question) => {
        asked.push(question);
        return answer;
      },
    });
  };
  const output = () => printed.join("\n");

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { ...TEST_REPL_SET, auth: { enable: true, customRootName: ROOT.user, customRootPwd: ROOT.password } } });
    root = await mongoose.createConnection(linkFor(ROOT)).asPromise();
    const resource = (collection: string) => ({ db: DB, collection });
    await root.db!.command({
      createRole: "catalogueImporter",
      privileges: [
        { resource: resource("courses"), actions: ["find", "insert", "update"] },
        { resource: resource("universities"), actions: ["find", "insert", "update"] },
        { resource: resource("auditLog"), actions: ["insert"] },
      ],
      roles: [],
    });
    await root.db!.command({ createUser: IRTAZA.user, pwd: IRTAZA.password, roles: ["catalogueImporter"] });
    link = linkFor(IRTAZA);
    dir = mkdtempSync(join(tmpdir(), "aa catalogue "));
  });
  afterAll(async () => {
    await root?.close();
    await replSet?.stop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    for (const name of ["courses", "universities", "auditLog"]) await docs(name).deleteMany({});
  });

  const GOOD = () => workbook([uni()], [course(), course({ "Course name": "BSc Second Course", x_course_id: "SECOND" })]);

  it("previews first and writes nothing unless the database name is typed", async () => {
    const path = save("UK list.xlsx", GOOD());
    for (const answer of ["", "yes", "aa_production"]) {
      expect(await run(["import", path], answer)).toBe("stopped");
      expect(asked[0]).toContain(DB);
      expect(output()).toMatch(/Universities: 1 new/);
      expect(output()).toMatch(/Courses: 2 new/);
      expect(output()).toMatch(/Nothing was written/);
    }
    for (const name of ["courses", "universities", "auditLog"]) expect(await docs(name).countDocuments()).toBe(0);
  });

  it("after confirming, imports and records who, which file and the counts", async () => {
    const path = save("UK list.xlsx", GOOD());
    expect(await run(["import", path], DB)).toBe("done");
    expect(await docs("universities").countDocuments()).toBe(1);
    const courses = await docs("courses").find().toArray();
    const university = await docs("universities").findOne();
    expect(courses).toHaveLength(2);
    expect(courses.every((item) => item.universityId === university!._id && item.universityActive === true)).toBe(true);
    expect(courses[0]!.updatedBy).toBe("laptop:irtaza-catalogue");
    const audit = await docs("auditLog").find().sort({ createdAt: 1, _id: 1 }).toArray();
    expect(audit.map((entry) => entry.action)).toEqual(["universities.catalogue_import_started", "universities.catalogue_imported"]);
    expect(audit[1]).toMatchObject({ actor: { type: "system", job: "catalogue-laptop" }, after: { by: "irtaza-catalogue", fileName: "UK list.xlsx", failedWrites: 0, counts: { courses: { new: 2 } } } });
  });

  it("running the same file again changes nothing and asks nothing", async () => {
    const path = save("UK list.xlsx", GOOD());
    await run(["import", path], DB);
    expect(await run(["import", path], DB)).toBe("nothing-to-do");
    expect(asked).toEqual([]);
    expect(output()).toMatch(/Courses: 0 new, 0 changed, 2 unchanged/);
    expect(await docs("auditLog").countDocuments()).toBe(2);
  });

  it("a fee and IELTS file updates courses in place", async () => {
    await run(["import", save("a.xlsx", GOOD())], DB);
    const before = await docs("courses").find().sort({ _id: 1 }).toArray();
    expect(await run(["import", save("b.xlsx", workbook([uni()], [course({ "IELTS overall": 7.5 }), course({ "Course name": "BSc Second Course", x_course_id: "SECOND", "IELTS overall": 5.5 })]))], DB)).toBe("done");
    const after = await docs("courses").find().sort({ _id: 1 }).toArray();
    expect(after.map((item) => item._id)).toEqual(before.map((item) => item._id));
    expect(after.map((item) => (item.english as { ielts: number }).ielts).sort()).toEqual([5.5, 7.5]);
  });

  it("skips rows with problems and saves the full list next to the file", async () => {
    const path = save("UK problems.xlsx", workbook([uni()], [course(), course({ "Course name": "=BAD()", Level: "wizard", x_course_id: "BAD" })]));
    expect(await run(["import", path], DB)).toBe("done");
    expect(await docs("courses").countDocuments()).toBe(1);
    const report = join(dir, "UK problems-problems.csv");
    expect(output()).toContain(report);
    expect(existsSync(report)).toBe(true);
    const csv = readFileSync(report, "utf8");
    expect(csv).toMatch(/Level/);
    // A formula in a cell never runs when the report is opened in Excel.
    expect(csv).not.toMatch(/"=/);
  });

  it("refuses a file that isn't a workbook and leaves the database alone", async () => {
    await expect(run(["import", save("broken.xlsx", new TextEncoder().encode("not a workbook"))], DB)).rejects.toThrow(/xlsx/i);
    await expect(run(["import", join(dir, "missing.xlsx")], DB)).rejects.toThrow(/find/i);
    expect(await docs("courses").countDocuments()).toBe(0);
  });

  it("refuses a login that can touch more than the catalogue", async () => {
    await expect(run(["import", save("UK list.xlsx", GOOD())], DB, linkFor(ROOT))).rejects.toThrow(/can do more than the catalogue/);
    expect(await docs("courses").countDocuments()).toBe(0);
  });

  it("the login itself can't read users or delete courses", async () => {
    const own = await mongoose.createConnection(link).asPromise();
    try {
      await expect(own.collection("users").findOne({})).rejects.toThrow(/not authorized/);
      await expect(own.collection("courses").deleteMany({})).rejects.toThrow(/not authorized/);
      await expect(own.collection("auditLog").updateMany({}, { $set: { action: "x" } })).rejects.toThrow(/not authorized/);
    } finally {
      await own.close();
    }
  });

  it("shows a whole country to students: preview, confirm, universities switched on too, audited", async () => {
    await run(["import", save("off.xlsx", workbook([uni({ Active: false })], [course({ Active: false }), course({ "Course name": "BSc Second Course", x_course_id: "SECOND", Active: false })]))], DB);
    await docs("auditLog").deleteMany({});

    expect(await run(["show", "GB"], "no")).toBe("stopped");
    expect(output()).toMatch(/2 courses/);
    expect(output()).toMatch(/1 university/);
    expect(await docs("courses").countDocuments({ active: true })).toBe(0);

    expect(await run(["show", "GB"], DB)).toBe("done");
    expect(await docs("courses").countDocuments({ active: true, universityActive: true })).toBe(2);
    expect(await docs("universities").countDocuments({ active: true })).toBe(1);
    const audit = await docs("auditLog").find().sort({ createdAt: 1, _id: 1 }).toArray();
    expect(audit.map((entry) => entry.action)).toEqual(["universities.visibility_started", "universities.visibility_changed"]);
    expect(audit[1]).toMatchObject({ after: { by: "irtaza-catalogue", country: "GB", level: null, active: true, courses: 2, universitiesSwitchedOn: 1 } });

    expect(await run(["show", "GB"], DB)).toBe("nothing-to-do");
    expect(await run(["hide", "GB", "--level", "masters"], DB)).toBe("nothing-to-do");
    expect(await run(["hide", "GB"], DB)).toBe("done");
    expect(await docs("courses").countDocuments({ active: true })).toBe(0);
  });

  describe("run by plain Node, as on the laptop", () => {
    const start = (args: string[], env: Record<string, string>) =>
      new Promise<{ code: number | null; text: string }>((resolve) => {
        const base: NodeJS.ProcessEnv = { ...process.env, ...env };
        if (!("CATALOGUE_DB_URL" in env)) delete base.CATALOGUE_DB_URL;
        const child = spawn(process.execPath, ["--import", pathToFileURL(join(process.cwd(), "scripts/app-imports.mjs")).href, "scripts/catalogue.mts", ...args], { env: base, stdio: ["ignore", "pipe", "pipe"] });
        let text = "";
        child.stdout.on("data", (data: Buffer) => (text += data.toString()));
        child.stderr.on("data", (data: Buffer) => (text += data.toString()));
        child.on("close", (code) => resolve({ code, text }));
      });

    it("previews, and stops when nobody can type the confirmation", async () => {
      const result = await start(["import", save("UK list.xlsx", GOOD())], { CATALOGUE_DB_URL: link });
      expect(result.text).toMatch(/Courses: 2 new/);
      expect(result.text).toMatch(/Nothing was written/);
      expect(result.text).not.toContain(IRTAZA.password);
      expect(await docs("courses").countDocuments()).toBe(0);
    });

    it("says what is missing without the link, and never shows the link or password", async () => {
      const missing = await start(["show", "GB"], {});
      expect(missing.code).toBe(1);
      expect(missing.text).toMatch(/CATALOGUE_DB_URL/);
      const wrong = await start(["show", "GB"], { CATALOGUE_DB_URL: link.replace(IRTAZA.password, "wrong-secret-value") });
      expect(wrong.code).toBe(1);
      expect(wrong.text).not.toMatch(/wrong-secret-value|mongodb:\/\//);
    });
  });
});
