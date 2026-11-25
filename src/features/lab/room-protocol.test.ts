import { describe, expect, it } from "vitest";

import { applyRoomOp, attendanceFrom, initialRoomState, removeParticipant } from "./room-protocol";

const teacher = "teacher";

describe("LAB-03 room rules", () => {
  it("only the keyboard holder (or an instructor) edits, with versions that only go up", () => {
    let state = initialRoomState("print(1)");
    expect(applyRoomOp(state, { t: "code", v: 1, code: "x" }, "student", false).accepted).toBe(false);
    state = applyRoomOp(state, { t: "code", v: 1, code: "a" }, teacher, true).state;
    state = applyRoomOp(state, { t: "control", driverId: "student" }, teacher, true).state;
    expect(applyRoomOp(state, { t: "code", v: 2, code: "b" }, "other", false).accepted).toBe(false);
    expect(applyRoomOp(state, { t: "code", v: 1, code: "b" }, "student", false)).toMatchObject({ accepted: false, reason: "stale version" });
    expect(applyRoomOp(state, { t: "code", v: 2, code: "b" }, "student", false).state).toMatchObject({ code: "b", version: 2 });
  });

  it("only instructors hand over, change mode or spotlight; students raise hands", () => {
    let state = initialRoomState("");
    expect(applyRoomOp(state, { t: "control", driverId: "student" }, "student", false).accepted).toBe(false);
    state = applyRoomOp(state, { t: "hand", raised: true }, "student", false).state;
    expect(state.raisedHands).toEqual(["student"]);
    state = applyRoomOp(state, { t: "control", driverId: "student" }, teacher, true).state;
    expect(state.raisedHands).toEqual([]);
    expect(applyRoomOp(state, { t: "mode", mode: "practice" }, "student", false).accepted).toBe(false);
    expect(applyRoomOp(state, { t: "spotlight", userId: "student" }, teacher, true).accepted).toBe(false);
    state = applyRoomOp(state, { t: "mode", mode: "practice" }, teacher, true).state;
    // In practice mode nobody types in the shared editor.
    expect(applyRoomOp(state, { t: "code", v: 1, code: "z" }, "student", false).accepted).toBe(false);
    expect(applyRoomOp(state, { t: "spotlight", userId: "student" }, teacher, true).state.spotlight).toBe("student");
  });

  it("rejects malformed changes and oversized code", () => {
    expect(applyRoomOp(initialRoomState(""), { t: "delete-everything" }, teacher, true).accepted).toBe(false);
    expect(applyRoomOp(initialRoomState(""), { t: "code", v: 1, code: "x".repeat(20_001) }, teacher, true).accepted).toBe(false);
  });

  it("someone who leaves loses the keyboard", () => {
    const state = applyRoomOp(initialRoomState(""), { t: "control", driverId: "student" }, teacher, true).state;
    expect(removeParticipant(state, "student").driverId).toBeNull();
  });
});

describe("LAB-06 attendance", () => {
  it("acceptance: 20 of 60 minutes is 33% and absent at a 70% threshold", () => {
    expect(attendanceFrom(20, 60, 70)).toEqual({ percent: 33, present: false });
    expect(attendanceFrom(45, 60, 70)).toEqual({ percent: 75, present: true });
    expect(attendanceFrom(90, 60, 70).percent).toBe(100);
  });
});
