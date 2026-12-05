/**
 * VINT-06: completion, attendance, on-time rate and eligibility, computed by a
 * pure function from submissions and attendance records (no database, no clock
 * except the one passed in), so it's unit tested and the same everywhere.
 */
export type ProgressTask = { key: string; dueDate: string; required: boolean };
export type ProgressSubmission = { taskKey: string; status: string; late: boolean };
export type ProgressCheckIn = { present: boolean };

export type Progress = {
  requiredTasks: number;
  acceptedRequired: number;
  completionPercent: number;
  checkIns: number;
  attended: number;
  attendancePercent: number;
  onTimePercent: number;
  missedDeadlines: number;
  eligible: boolean;
  atRisk: boolean;
};

const percent = (part: number, whole: number) => (whole === 0 ? 100 : Math.floor((part / whole) * 1000) / 10);

/**
 * `today` is a YYYY-MM-DD date in the programme's time zone. A deadline is
 * missed when the day has passed and nothing was submitted, or the work was
 * submitted late. At risk: 2+ missed deadlines or attendance under 70% (SRD 4.11 step 7).
 */
export function computeProgress(input: { tasks: readonly ProgressTask[]; submissions: readonly ProgressSubmission[]; checkIns: readonly ProgressCheckIn[]; attendanceThreshold: number; today: string; atRiskAttendance?: number }): Progress {
  const required = input.tasks.filter((task) => task.required);
  const byTask = new Map(input.submissions.map((submission) => [submission.taskKey, submission]));
  const acceptedRequired = required.filter((task) => byTask.get(task.key)?.status === "accepted").length;
  const due = input.tasks.filter((task) => task.dueDate < input.today || byTask.has(task.key));
  const missedDeadlines = input.tasks.filter((task) => {
    const submission = byTask.get(task.key);
    return submission ? submission.late : task.dueDate < input.today;
  }).length;
  const onTime = due.filter((task) => {
    const submission = byTask.get(task.key);
    return submission !== undefined && !submission.late;
  }).length;
  const attended = input.checkIns.filter((checkIn) => checkIn.present).length;
  const completionPercent = percent(acceptedRequired, required.length);
  const attendancePercent = percent(attended, input.checkIns.length);
  return {
    requiredTasks: required.length,
    acceptedRequired,
    completionPercent,
    checkIns: input.checkIns.length,
    attended,
    attendancePercent,
    onTimePercent: percent(onTime, due.length),
    missedDeadlines,
    eligible: required.length > 0 && acceptedRequired === required.length && attendancePercent >= input.attendanceThreshold,
    atRisk: missedDeadlines >= 2 || (input.checkIns.length > 0 && attendancePercent < (input.atRiskAttendance ?? 70)),
  };
}

/**
 * Why "Issue certificate" isn't available yet, in words, or null when it is. Uses only what
 * the partner's page already has: eligibility, whether the evaluation is saved, and the
 * programme's last day. The server checks all of this again when the button is used.
 */
export function certificateBlockedReason(input: { eligible: boolean; hasEvaluation: boolean; endDate: string; today: string; endDateLabel: string }): string | null {
  if (!input.eligible && !input.hasEvaluation) return "Available once all required tasks are accepted, attendance is met and the evaluation is saved.";
  if (!input.eligible) return "Available once all required tasks are accepted and attendance is met.";
  if (!input.hasEvaluation) return "Available once the evaluation is saved.";
  if (input.today <= input.endDate) return `Available from the day after the programme ends (${input.endDateLabel}).`;
  return null;
}

/** A plan week's heading: "Week 2: Research", or just "Week 1" when the title only repeats the week number. */
export function weekHeading(week: number, title: string): string {
  const trimmed = title.trim();
  if (!trimmed || trimmed.toLowerCase().replace(/\s+/g, " ") === `week ${week}`) return `Week ${week}`;
  return `Week ${week}: ${trimmed}`;
}
