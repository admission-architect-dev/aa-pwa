/**
 * Admission Architect job scheduler: a free Cloudflare Worker that calls the
 * app's job endpoints on time (docs/SCHEDULED_JOBS.md). It runs every minute
 * and decides which jobs are due from the minute of the hour.
 *
 * Set in the Worker's settings (never in this file):
 *   APP_URL     e.g. https://aa-pwa-staging.netlify.app  (variable)
 *   JOB_SECRET  the same value as the app's JOB_SECRET    (secret)
 *
 * Every job is safe to call twice and takes a lock (GUARD-10), so a late or
 * repeated call does no harm. A job answering 409 is already running: fine.
 */
const SCHEDULE = [
  { path: "mock-engine", every: 2 },
  { path: "speaking", every: 2 },
  { path: "notifications", every: 5 },
  { path: "bookings", every: 5 },
  { path: "lead-sla", every: 15 },
  { path: "payments", every: 15, offset: 1 },
  { path: "privacy", every: 60, offset: 7 },
  { path: "applications", every: 60, offset: 9 },
  { path: "internships", every: 60, offset: 11 },
  { path: "support", every: 60, offset: 13 },
  { path: "guard", every: 60, offset: 17 },
  // Daily jobs at 03:20 and 03:25 UTC (08:20 and 08:25 in Pakistan).
  { path: "audit-export", daily: { hour: 3, minute: 20 } },
  { path: "mock-sample-cleanup", daily: { hour: 3, minute: 25 } },
];

export function dueJobs(date) {
  const minuteOfDay = date.getUTCHours() * 60 + date.getUTCMinutes();
  return SCHEDULE.filter((job) => {
    if (job.daily) return date.getUTCHours() === job.daily.hour && date.getUTCMinutes() === job.daily.minute;
    return (minuteOfDay - (job.offset ?? 0)) % job.every === 0;
  }).map((job) => job.path);
}

async function callJob(env, path) {
  const base = String(env.APP_URL || "").replace(/\/+$/, "");
  if (!base.startsWith("https://") || !env.JOB_SECRET) return { path, status: "not configured" };
  try {
    const response = await fetch(`${base}/api/v1/jobs/${path}`, { method: "POST", headers: { Authorization: `Bearer ${env.JOB_SECRET}` } });
    return { path, status: response.status };
  } catch (error) {
    return { path, status: `error: ${error instanceof Error ? error.message : "unknown"}` };
  }
}

const worker = {
  async scheduled(controller, env, ctx) {
    const jobs = dueJobs(new Date(controller.scheduledTime));
    ctx.waitUntil(
      Promise.all(jobs.map((path) => callJob(env, path))).then((results) => {
        const failed = results.filter((result) => typeof result.status !== "number" || (result.status >= 400 && result.status !== 409));
        // Shown in the Worker's logs; the app's own alerts cover what the jobs find.
        if (failed.length > 0) console.error(JSON.stringify({ event: "jobs.failed", failed }));
        else if (results.length > 0) console.log(JSON.stringify({ event: "jobs.ok", jobs: results.map((result) => result.path) }));
      }),
    );
  },
  // No public behaviour: anyone opening the Worker's address gets 404.
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
};

export default worker;
