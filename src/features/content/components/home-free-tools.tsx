import { BookOpen, Calculator, type LucideIcon, MessagesSquare, NotebookPen } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import { getCachedCostOptions } from "@/features/cost/server/cost-queries";
import { getLiveSampleForm } from "@/features/mock-tests/server/sample-queries";

import { listPublishedArticles } from "../server/content-queries";

type Tool = { title: string; description: string; href: string; icon: LucideIcon };

const ASSISTANT: Tool = { title: "AI assistant", description: "Ask about studying abroad and get answers drawn from our guides.", href: "/assistant", icon: MessagesSquare };

/** Asks one cached source whether a tool has content; any failure just hides the card. */
async function ready(check: () => Promise<boolean>, event: string): Promise<boolean> {
  try {
    return await check();
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event, error: error instanceof Error ? error.message : "unknown" }));
    return false;
  }
}

function ToolList({ tools }: { tools: readonly Tool[] }) {
  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2">
      {tools.map(({ title, description, href, icon: Icon }) => (
        <li key={href}>
          <Link href={href} className="group flex h-full gap-4 rounded-card border border-line bg-surface p-5 no-underline transition-colors hover:border-brand">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-strong">
              <Icon className="size-5" />
            </span>
            <span>
              <span className="block font-semibold group-hover:text-brand-strong">{title}</span>
              <span className="mt-1 block text-ink-muted">{description}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Public tools that work without an account. A card only appears once its content is live
 * (R95), so a visitor never lands on a "coming soon" page from here.
 */
export async function HomeFreeTools() {
  // Request time, so builds don't need the database; each source is cached on its own.
  await connection();
  const [costs, sample, guides] = await Promise.all([
    ready(async () => (await getCachedCostOptions(UK_COST_STRUCTURE.country)) !== null, "home.cost_check_failed"),
    ready(async () => (await getLiveSampleForm()) !== null, "home.sample_check_failed"),
    ready(async () => (await listPublishedArticles("guide")).length > 0, "home.guides_check_failed"),
  ]);
  const tools: Tool[] = [
    ...(costs ? [{ title: "Cost calculator", description: "Estimate your monthly living costs before you apply.", href: "/cost-calculator", icon: Calculator }] : []),
    ...(sample ? [{ title: "Free IELTS reading test", description: "Try a timed reading test and see your estimated score straight away.", href: "/ielts-sample", icon: NotebookPen }] : []),
    ASSISTANT,
    ...(guides ? [{ title: "Guides", description: "Read our team's advice on planning your study abroad.", href: "/guides", icon: BookOpen }] : []),
  ];
  return <ToolList tools={tools} />;
}

export function HomeFreeToolsFallback() {
  return <ToolList tools={[ASSISTANT]} />;
}

export function HomeFreeToolsSection({ children }: { children: React.ReactNode }) {
  return (
    <section aria-labelledby="home-free-title" className="mx-auto max-w-content px-4 pb-16 sm:px-6">
      <h2 id="home-free-title" className="text-2xl font-bold tracking-tight">
        Try it free, no account needed
      </h2>
      {children}
    </section>
  );
}
