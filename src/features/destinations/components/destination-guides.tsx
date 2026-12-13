import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import clsx from "clsx";

import { ARTICLE_TYPE_PATHS } from "@/features/content/constants/article.constants";
import { listGuidesForCountries } from "@/features/content/server/content-queries";
import type { PublicArticleSummary } from "@/features/content/server/content-reads";

import type { Destination } from "../data/types";
import { guideCountryCodes } from "../lib";
import { SECTION } from "./shared";

/**
 * A6: published guides tagged with this destination's country (or, for a regional overview,
 * its countries). Request time and inside <Suspense>, so the page itself never needs the
 * database; with no guides, or the database down, the section isn't shown.
 */
export async function DestinationGuides({ destination }: { destination: Destination }) {
  const codes = guideCountryCodes(destination);
  if (codes.length === 0) return null;
  await connection();
  let guides: PublicArticleSummary[];
  try {
    guides = await listGuidesForCountries(codes);
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "destinations.guides_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return null;
  }
  if (guides.length === 0) return null;
  return (
    <section aria-labelledby="destination-guides-title" className={clsx(SECTION, "flex flex-col gap-6 pb-16 md:pb-20")}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="destination-guides-title" className="text-[1.625rem] font-extrabold text-brand sm:text-[1.875rem]">
          Guides for studying in {destination.name}
        </h2>
        <Link href={ARTICLE_TYPE_PATHS.guide} className="inline-flex min-h-11 items-center font-bold text-link underline-offset-2 hover:underline">
          All guides
        </Link>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link href={`${ARTICLE_TYPE_PATHS.guide}/${guide.slug}`} className="flex h-full flex-col gap-2 rounded-[18px] border border-line bg-surface p-5 no-underline hover:border-brand">
              <span className="text-lg font-bold text-brand">{guide.title}</span>
              <span className="text-[0.9375rem] leading-relaxed text-ink-muted">{guide.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
