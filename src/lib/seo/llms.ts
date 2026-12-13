import "server-only";

import { SITE_CONFIG } from "@/config/site";
import { allDestinations, destinationHref, HUB_PATH, serviceSummary } from "@/features/destinations/lib";

/**
 * The text of public/llms.txt (llmstxt.org): a short map of the public site for AI search tools.
 * Built from the destination data. A test fails when public/llms.txt no longer matches; refresh it with
 *   WRITE_LLMS_TXT=1 pnpm test src/lib/seo/llms.test.ts
 * It's a static file (no Route Handler, so no access check is needed) with links to the live site,
 * and the proxy skips paths with a file extension, so the staging password never blocks it.
 */
export function llmsText(): string {
  const link = (name: string, path: string, note?: string) => `- [${name}](${SITE_CONFIG.url}${path})${note ? `: ${note}` : ""}`;
  return [
    `# ${SITE_CONFIG.name}`,
    "",
    `> ${serviceSummary()}`,
    "",
    "## Destinations",
    "",
    link("Compare study destinations", HUB_PATH, "intakes, tuition, work rights and work after graduating, side by side"),
    ...allDestinations().map((destination) => link(destination.title, destinationHref(destination.slug))),
    "",
    "## Services",
    "",
    link("Study abroad services", "/study-abroad-services", "university shortlisting, personal statements, applications, visa guidance, school mentoring and virtual internships"),
    link("Virtual internships for school students in Pakistan", "/virtual-internships-for-students"),
    link("About us and our co-founder", "/about"),
    "",
    "## Guides and insights",
    "",
    link("Guides", "/guides", "step-by-step guides to studying abroad"),
    link("Insights", "/insights", "news and analysis on admissions and study destinations"),
    "",
    "## Free tools",
    "",
    link("UK student living cost calculator", "/cost-calculator"),
    link("Free IELTS Reading practice test", "/ielts-sample"),
    link("Ask Archie, our AI study guide", "/assistant"),
    "",
  ].join("\n");
}
