import { BookOpen, Calculator, Globe2, type LucideIcon, NotebookPen } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { ArchieMark } from "@/components/brand/archie-mark";
import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { getCachedCostOptions } from "@/features/cost/server/cost-queries";
import { getLiveSampleForm } from "@/features/mock-tests/server/sample-queries";

import { listPublishedArticles } from "../server/content-queries";

type Tool = { title: string; description: string; href: string; icon: LucideIcon | "archie" };

const ASSISTANT: Tool = { title: "Ask Archie", description: "Our AI guide answers questions about studying abroad from our guides.", href: "/assistant", icon: "archie" };
const COST_CALCULATOR: Tool = { title: "Cost calculator", description: "Estimate your monthly living costs before you apply.", href: "/cost-calculator", icon: Calculator };
const IELTS_SAMPLE: Tool = { title: "Free IELTS reading test", description: "Try a timed reading test and see your estimated score straight away.", href: "/ielts-sample", icon: NotebookPen };
const GUIDES: Tool = { title: "Guides", description: "Read our team's advice on planning your study abroad.", href: "/guides", icon: BookOpen };
/** Static pages: always shown, no database check. */
const DESTINATIONS: Tool = { title: "Destination guides", description: "Study in the UK, USA, Canada, Australia or Europe: costs, visas and work rights.", href: "/study-in/uk", icon: Globe2 };

/** Every free tool, in display order (review 2026-12-03). */
export const FREE_TOOLS: readonly Tool[] = [ASSISTANT, COST_CALCULATOR, IELTS_SAMPLE, GUIDES, DESTINATIONS];

/**
 * Asks one cached source whether a tool has content. Only a confirmed "no content yet" hides
 * the card (R95: no landing on "coming soon"); if the check itself fails (e.g. the database is
 * unreachable) the card still shows, so the row never collapses to a single card (review 2026-12-03).
 */
async function hasContent(check: () => Promise<boolean>, event: string): Promise<boolean> {
  try {
    return await check();
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event, error: error instanceof Error ? error.message : "unknown" }));
    return true;
  }
}

function ToolList({ tools }: { tools: readonly Tool[] }) {
  return (
    <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map(({ title, description, href, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            className="group flex h-full min-h-11 gap-4 rounded-[18px] border border-line bg-surface p-5 no-underline transition-colors hover:border-brand"
          >
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-link">
              {Icon === "archie" ? <ArchieMark size={26} tone="navy" /> : <Icon className="size-5" />}
            </span>
            <span>
              <span className="flex items-center gap-1.5 font-bold text-brand">
                {title}
                <span aria-hidden="true" className="text-gold-ink transition-transform group-hover:translate-x-0.5">
                  →
                </span>
              </span>
              <span className="mt-1 block text-[0.9375rem] leading-relaxed text-ink-muted">{description}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Public tools that work without an account. */
export async function HomeFreeTools() {
  // Request time, so builds don't need the database; each source is cached on its own.
  await connection();
  const [costs, sample, guides] = await Promise.all([
    hasContent(async () => (await getCachedCostOptions(UK_COST_STRUCTURE.country)) !== null, "home.cost_check_failed"),
    hasContent(async () => (await getLiveSampleForm()) !== null, "home.sample_check_failed"),
    hasContent(async () => (await listPublishedArticles("guide")).length > 0, "home.guides_check_failed"),
  ]);
  const shown = new Map<Tool, boolean>([
    [ASSISTANT, true],
    [COST_CALCULATOR, costs],
    [IELTS_SAMPLE, sample],
    [GUIDES, guides],
    [DESTINATIONS, true],
  ]);
  return <ToolList tools={FREE_TOOLS.filter((tool) => shown.get(tool))} />;
}

/** Shown while the checks stream in: the full row, so the layout doesn't jump in the usual case. */
export function HomeFreeToolsFallback() {
  return <ToolList tools={FREE_TOOLS} />;
}

/** "Try it free" block, shown inside the home Tools section. */
export function HomeFreeToolsSection({ children }: { children: React.ReactNode }) {
  return (
    <div role="group" aria-labelledby="home-free-title" className="border-t border-line pt-10">
      <h3 id="home-free-title" className="text-2xl font-extrabold tracking-[-0.01em] text-brand">
        Try it free, no account needed
      </h3>
      {children}
    </div>
  );
}
