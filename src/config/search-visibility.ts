/**
 * R69: staging is reachable by URL on the free host, so it must never appear in
 * search results. Uses a response header rather than a robots.txt block, because
 * a crawler blocked by robots.txt can't see noindex and may still list the URL.
 * This is not access control. No import of env.ts: next.config.ts uses this too.
 */
export function isStaging(appEnv: string | undefined): boolean {
  return appEnv?.trim().toLowerCase() === "staging";
}

export function searchVisibilityHeaders(appEnv: string | undefined): { key: string; value: string }[] {
  return isStaging(appEnv) ? [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] : [];
}
