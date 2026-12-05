import { describe, expect, it } from "vitest";

import { certificateBlockedReason, computeProgress, weekHeading } from "./progress";

const tasks = [
  { key: "t1", dueDate: "2027-01-10", required: true },
  { key: "t2", dueDate: "2027-01-17", required: true },
  { key: "t3", dueDate: "2027-01-24", required: false },
];
const attendance = (present: number, total: number) => Array.from({ length: total }, (_, index) => ({ present: index < present }));
const allAccepted = [
  { taskKey: "t1", status: "accepted", late: false },
  { taskKey: "t2", status: "accepted", late: false },
];

describe("VINT-06 progress", () => {
  it("acceptance: 100% tasks + 79% attendance is not eligible when the threshold is 80%", () => {
    const result = computeProgress({ tasks, submissions: allAccepted, checkIns: attendance(79, 100), attendanceThreshold: 80, today: "2027-02-01" });
    expect(result.completionPercent).toBe(100);
    expect(result.attendancePercent).toBe(79);
    expect(result.eligible).toBe(false);
  });

  it("is eligible at exactly the threshold with every required task accepted (optional tasks don't count)", () => {
    expect(computeProgress({ tasks, submissions: allAccepted, checkIns: attendance(8, 10), attendanceThreshold: 80, today: "2027-02-01" }).eligible).toBe(true);
  });

  it("a task waiting for revision isn't complete", () => {
    const result = computeProgress({ tasks, submissions: [allAccepted[0]!, { taskKey: "t2", status: "revision_requested", late: false }], checkIns: [], attendanceThreshold: 80, today: "2027-02-01" });
    expect(result.completionPercent).toBe(50);
    expect(result.eligible).toBe(false);
  });

  it("flags at risk after two missed deadlines or attendance under 70%", () => {
    expect(computeProgress({ tasks, submissions: [], checkIns: [], attendanceThreshold: 80, today: "2027-01-18" })).toMatchObject({ missedDeadlines: 2, atRisk: true });
    expect(computeProgress({ tasks, submissions: [{ taskKey: "t1", status: "accepted", late: true }], checkIns: [], attendanceThreshold: 80, today: "2027-01-12" })).toMatchObject({ missedDeadlines: 1, atRisk: false });
    expect(computeProgress({ tasks, submissions: [], checkIns: attendance(6, 10), attendanceThreshold: 80, today: "2027-01-01" }).atRisk).toBe(true);
    expect(computeProgress({ tasks, submissions: [], checkIns: [], attendanceThreshold: 80, today: "2027-01-01" }).atRisk).toBe(false);
  });

  it("on-time rate counts only tasks already due or submitted", () => {
    const result = computeProgress({ tasks, submissions: [{ taskKey: "t1", status: "accepted", late: false }, { taskKey: "t2", status: "submitted", late: true }], checkIns: [], attendanceThreshold: 80, today: "2027-01-18" });
    expect(result.onTimePercent).toBe(50);
  });
});

describe("certificate button reason (partner review)", () => {
  const base = { eligible: true, hasEvaluation: true, endDate: "2027-02-28", today: "2027-03-01", endDateLabel: "28 Feb 2027" };
  it("is available once eligible, evaluated and the programme has ended", () => {
    expect(certificateBlockedReason(base)).toBeNull();
  });
  it("says what's missing, in words", () => {
    expect(certificateBlockedReason({ ...base, eligible: false, hasEvaluation: false })).toBe("Available once all required tasks are accepted, attendance is met and the evaluation is saved.");
    expect(certificateBlockedReason({ ...base, eligible: false })).toBe("Available once all required tasks are accepted and attendance is met.");
    expect(certificateBlockedReason({ ...base, hasEvaluation: false })).toBe("Available once the evaluation is saved.");
    expect(certificateBlockedReason({ ...base, today: "2027-02-28" })).toBe("Available from the day after the programme ends (28 Feb 2027).");
  });
});

describe("weekHeading", () => {
  it("doesn't repeat the week when the title is just the week number", () => {
    expect(weekHeading(1, "Week 1")).toBe("Week 1");
    expect(weekHeading(1, " week  1 ")).toBe("Week 1");
    expect(weekHeading(2, "")).toBe("Week 2");
    expect(weekHeading(2, "Research")).toBe("Week 2: Research");
    // A different week number in the title is the partner's wording: keep it.
    expect(weekHeading(3, "Week 2 catch-up")).toBe("Week 3: Week 2 catch-up");
  });
});
