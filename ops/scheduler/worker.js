/**
 * Admission Architect job scheduler: a free Cloudflare Worker that calls the
 * app's job endpoint on time (docs/SCHEDULED_JOBS.md). It runs every minute
 * and calls the app's tick endpoint at each quarter hour.
 *
 * Set in the Worker's settings (never in this file):
 *   APP_URL     e.g. https://aa-pwa-staging.netlify.app  (variable)
 *   JOB_SECRET  the same value as the app's JOB_SECRET    (secret)
 *
 * Every job is safe to call twice and takes a lock (GUARD-10), so a late or
 * repeated call does no harm. A job answering 409 is already running: fine.
 */
// R144: one call every 15 minutes. The app decides which jobs are due
// (src/features/scheduler/server/tick.ts), so the site is started ~96 times
// a day instead of ~2,350. The Worker's own cron can stay "* * * * *" (it is
// free on Cloudflare) or be set to "*/15 * * * *".
const SCHEDULE = [{ path: "tick", every: 15 }];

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
