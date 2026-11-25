import { z } from "zod";

import { MAX_CODE_LENGTH, MAX_OUTPUT_LENGTH } from "./constants";

/**
 * LAB-03: what a participant may change in a live room, as a pure function.
 * Ported from the classroom prototype (decision Q38) and enforced on the
 * server: a view-only student's edit is rejected and everyone keeps the
 * server's copy. `senderId` is the signed-in user, never a client claim.
 */
const userId = z.string().min(1).max(64);

export const runOutputSchema = z.object({
  runId: z.string().min(1).max(64),
  status: z.enum(["ok", "error", "timeout"]),
  text: z.string().max(MAX_OUTPUT_LENGTH + 100),
});

export const roomOpSchema = z.discriminatedUnion("t", [
  /** Whole editor text, with a version that only goes up. */
  z.object({ t: z.literal("code"), v: z.number().int().min(1), code: z.string().max(MAX_CODE_LENGTH) }),
  /** Instructor hands the keyboard to someone (null = takes it back). */
  z.object({ t: z.literal("control"), driverId: userId.nullable() }),
  z.object({ t: z.literal("output"), output: runOutputSchema }),
  z.object({ t: z.literal("hand"), raised: z.boolean() }),
  /** LAB-04: everyone works on a private copy, or back to the shared editor. */
  z.object({ t: z.literal("mode"), mode: z.enum(["shared", "practice"]) }),
  /** LAB-04: show one student's practice copy to the class (null = stop). */
  z.object({ t: z.literal("spotlight"), userId: userId.nullable() }),
]);
export type RoomOp = z.infer<typeof roomOpSchema>;

export type RunOutput = z.infer<typeof runOutputSchema> & { by: string };

export type RoomState = {
  code: string;
  version: number;
  /** Who may type and run. Null means the instructors. */
  driverId: string | null;
  output: RunOutput | null;
  raisedHands: string[];
  mode: "shared" | "practice";
  spotlight: string | null;
};

export function initialRoomState(code: string): RoomState {
  return { code, version: 0, driverId: null, output: null, raisedHands: [], mode: "shared", spotlight: null };
}

export type ApplyResult = { state: RoomState; accepted: boolean; reason?: string };

const reject = (state: RoomState, reason: string): ApplyResult => ({ state, accepted: false, reason });

/** May this person type in the shared editor now? */
export function canEdit(state: RoomState, senderId: string, isInstructor: boolean): boolean {
  if (state.mode === "practice") return false;
  return state.driverId === null ? isInstructor : state.driverId === senderId || isInstructor;
}

export function applyRoomOp(state: RoomState, raw: unknown, senderId: string, isInstructor: boolean): ApplyResult {
  const parsed = roomOpSchema.safeParse(raw);
  if (!parsed.success) return reject(state, "invalid change");
  const op = parsed.data;
  switch (op.t) {
    case "code":
      if (!canEdit(state, senderId, isInstructor)) return reject(state, "You don't have the keyboard right now.");
      if (op.v !== state.version + 1) return reject(state, "stale version");
      return { accepted: true, state: { ...state, code: op.code, version: op.v } };
    case "control":
      if (!isInstructor) return reject(state, "Only the instructor hands over the keyboard.");
      return { accepted: true, state: { ...state, driverId: op.driverId, raisedHands: state.raisedHands.filter((id) => id !== op.driverId) } };
    case "output":
      if (!canEdit(state, senderId, isInstructor) && !(state.mode === "practice" && isInstructor)) return reject(state, "Only the keyboard holder shares output.");
      return { accepted: true, state: { ...state, output: { ...op.output, by: senderId } } };
    case "hand": {
      if (isInstructor) return reject(state, "Instructors don't raise a hand.");
      const others = state.raisedHands.filter((id) => id !== senderId);
      return { accepted: true, state: { ...state, raisedHands: op.raised ? [...others, senderId] : others } };
    }
    case "mode":
      if (!isInstructor) return reject(state, "Only the instructor changes the mode.");
      return { accepted: true, state: { ...state, mode: op.mode, spotlight: null } };
    case "spotlight":
      if (!isInstructor) return reject(state, "Only the instructor spotlights work.");
      if (state.mode !== "practice") return reject(state, "Spotlight works in practice mode.");
      return { accepted: true, state: { ...state, spotlight: op.userId } };
  }
}

/** Someone left or was removed: they lose the keyboard and their raised hand. */
export function removeParticipant(state: RoomState, id: string): RoomState {
  return { ...state, raisedHands: state.raisedHands.filter((hand) => hand !== id), driverId: state.driverId === id ? null : state.driverId, spotlight: state.spotlight === id ? null : state.spotlight };
}

/** LAB-06: percent of the session's minutes with a heartbeat, and whether it counts. */
export function attendanceFrom(presentMinutes: number, sessionMinutes: number, thresholdPercent: number): { percent: number; present: boolean } {
  const percent = sessionMinutes <= 0 ? 0 : Math.min(100, Math.floor((presentMinutes / sessionMinutes) * 100));
  return { percent, present: percent >= thresholdPercent };
}
