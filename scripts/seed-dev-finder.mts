/**
 * Made-up courses for the dev database ONLY (aa_dev), to check "Find my right fit" on this computer:
 * three universities called "TEST University …" and 60 courses called "TEST …". With a result of
 * 78% they cover Safe, Target, Reach and "Can't rate yet", with and without a fee, a placement year
 * and a foundation year, in Leeds, Manchester and Sydney.
 *
 * It only adds records, all marked "seed-dev-finder", and stops if they're already there.
 * --remove deletes the marked records and nothing else. Refuses any database but aa_dev.
 *
 *   node --env-file=.env.local scripts/seed-dev-finder.mts
 *   node --env-file=.env.local scripts/seed-dev-finder.mts --remove
 */
import { randomUUID } from "node:crypto";

import mongoose from "mongoose";

const DEV_DATABASE = "aa_dev";
const MARK = "seed-dev-finder";

type Kind = { minPercent: number | null; fee: boolean; ielts: number | null };
/** Known fee, IELTS and entry minimum = rated. Against 78%: 60 is Safe, 74 is Target, 85 is Reach. */
const RATED: Kind[] = [60, 74, 85].flatMap((minPercent) => [6, 6.5, 7].map((ielts) => ({ minPercent, fee: true, ielts })));
const UNRATED: Kind[] = [
  { minPercent: null, fee: true, ielts: 6.5 },
  { minPercent: 70, fee: false, ielts: 6 },
  { minPercent: null, fee: false, ielts: null },
];
const SUBJECTS = [
  { key: "business", name: "Business Management" },
  { key: "computer-science", name: "Computer Science" },
] as const;
const TOTAL = 60;

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  await mongoose.connect(uri, process.env.MONGODB_DB ? { dbName: process.env.MONGODB_DB } : {});
  const db = mongoose.connection.db;
  if (!db || db.databaseName !== DEV_DATABASE) throw new Error(`Refusing to run on "${db?.databaseName}". This script only writes to ${DEV_DATABASE}.`);
  type Doc = { _id: string; updatedBy: string } & Record<string, unknown>;
  const universities = db.collection<Doc>("universities");
  const courses = db.collection<Doc>("courses");

  if (process.argv.includes("--remove")) {
    const { deletedCount: courseCount } = await courses.deleteMany({ updatedBy: MARK });
    const { deletedCount: universityCount } = await universities.deleteMany({ updatedBy: MARK });
    console.log(`Removed ${courseCount} test courses and ${universityCount} test universities from ${db.databaseName}.`);
    return;
  }
  if ((await universities.countDocuments({ updatedBy: MARK })) > 0) {
    console.log("The test courses are already there. Nothing was added.");
    return;
  }

  const now = new Date();
  const stamp = { active: true, createdAt: now, updatedAt: now, updatedBy: MARK };
  const places = [
    { name: "TEST University Leeds", country: "GB", city: "Leeds", currency: "GBP" },
    { name: "TEST University Manchester", country: "GB", city: "Manchester", currency: "GBP" },
    { name: "TEST University Sydney", country: "AU", city: "Sydney", currency: "AUD" },
  ].map((place) => ({ ...place, id: randomUUID() as string }));
  const rows = Array.from({ length: TOTAL }, (_, index) => {
    const kind = RATED[index] ?? UNRATED[index % UNRATED.length]!;
    const place = index >= TOTAL - 6 ? places[2]! : places[index % 2]!;
    const subject = SUBJECTS[Math.floor(index / 2) % SUBJECTS.length]!;
    return {
      _id: randomUUID() as string,
      universityId: place.id,
      universityName: place.name,
      country: place.country,
      city: place.city,
      name: `TEST ${subject.name} ${index + 1}`,
      level: "bachelors",
      subject: subject.key,
      durationMonths: index % 4 === 0 ? 48 : 36,
      intakes: [9],
      tuition: kind.fee ? { amountMinor: (9_000 + (index % 9) * 500) * 100, currency: place.currency, academicYear: "2027/28", sourceUrl: "https://www.example.com/fees", verifiedOn: now } : null,
      english: { ielts: kind.ielts, note: "" },
      academic: { minPercent: kind.minPercent, note: "" },
      deadline: null,
      courseUrl: `https://www.example.com/test-course-${index + 1}`,
      internalNotes: "",
      entryRoute: index % 5 === 0 ? "includes_foundation" : "direct",
      qualificationType: null,
      campus: "",
      features: index % 4 === 0 ? ["Placement year"] : [],
      externalIds: { ukprn: null, courseId: null, ucasCode: null },
      externalKey: null,
      feeReviewNote: null,
      universityActive: true,
      bestRank: null,
      ...stamp,
    };
  });
  await universities.insertMany(
    places.map(({ id, name, country, city }) => ({ _id: id, name, country, city, website: "https://www.example.com", rankings: [], internal: { notes: "", pathwayProvider: null, commissionPercent: null, partner: false }, ...stamp })),
  );
  await courses.insertMany(rows);
  console.log(`Added ${rows.length} test courses at ${places.length} test universities to ${db.databaseName}.`);
}

try {
  await main();
} catch (error) {
  // Connection errors can carry the server's address: print the reason only for our own refusals.
  console.error(error instanceof Error && error.name === "Error" ? error.message : "The script stopped: the database couldn't be reached or refused a record.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
