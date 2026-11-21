import "server-only";

import { Schema } from "mongoose";

import { UserModel } from "@/lib/auth/user.model";
import { defineModel } from "@/lib/db/connect";

type AssignmentCounter = { _id: string; sequence: number };

const counterSchema = new Schema<AssignmentCounter>(
  { _id: { type: String, required: true }, sequence: { type: Number, required: true, default: 0 } },
  { collection: "leadAssignment", versionKey: false, strict: true },
);
const AssignmentCounterModel = defineModel<AssignmentCounter>("LeadAssignmentCounter", counterSchema);

const COUNTER_ID = "round-robin";

async function nextSequence(): Promise<number> {
  const bump = () =>
    AssignmentCounterModel.findOneAndUpdate({ _id: COUNTER_ID }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: "after", lean: true });
  const counter = await bump().catch((error: unknown) => {
    // Two first-ever assignments can race on the upsert; the loser simply retries.
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) return bump();
    throw error;
  });
  if (!counter) throw new Error("Assignment counter missing");
  return counter.sequence;
}

/**
 * Round-robin across active Mentors (decision 2026-11-21; the SRD's destination
 * matching is [TBC]). Null when there are none: the lead waits in the Admin inbox.
 */
export async function assignNextMentor(): Promise<string | null> {
  const mentors = await UserModel.find({ role: "mentor", status: "active" }, { _id: 1 }).sort({ _id: 1 }).lean();
  if (mentors.length === 0) return null;
  const sequence = await nextSequence();
  return mentors[(sequence - 1) % mentors.length]?._id ?? null;
}
