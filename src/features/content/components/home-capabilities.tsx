import Link from "next/link";
import { BookOpen, Calculator, MessagesSquare, NotebookPen, type LucideIcon } from "lucide-react";

import { WAITLIST_HREF } from "@/features/auth/sign-up-status";

type Capability = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

/** Phase 0 (SRD 11): only tools that work today get a card and a link. */
const LIVE_TOOLS: readonly Capability[] = [
  {
    title: "Cost calculator",
    description: "Estimate your monthly living costs before you apply.",
    href: "/cost-calculator",
    icon: Calculator,
  },
  {
    title: "Free IELTS reading test",
    description: "Try a timed reading test and see your score straight away.",
    href: "/ielts-sample",
    icon: NotebookPen,
  },
  {
    title: "AI assistant",
    description: "Ask about studying abroad and get answers drawn from our guides.",
    href: "/assistant",
    icon: MessagesSquare,
  },
  {
    title: "Guides",
    description: "Read our team's advice on planning your study abroad.",
    href: "/guides",
    icon: BookOpen,
  },
];

/** Planned, not built: named without links so nobody lands on an empty page. */
const COMING_NEXT = ["University finder", "Full mock tests and speaking practice", "Document vault", "One-to-one mentorship"] as const;

export function HomeCapabilities() {
  return (
    <section aria-labelledby="home-capabilities-title" className="mx-auto max-w-content px-4 py-16 sm:px-6">
      <div className="max-w-2xl">
        <h2 id="home-capabilities-title" className="text-3xl font-bold tracking-tight">
          Free to use today
        </h2>
        <p className="mt-3 text-lg text-ink-muted">No account needed. Start wherever you are in your plan.</p>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {LIVE_TOOLS.map(({ title, description, href, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-card border border-line bg-surface p-6 no-underline transition-colors hover:border-brand"
            >
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-lg bg-brand-soft text-brand-strong">
                <Icon className="size-5" />
              </span>
              <span className="mt-4 text-lg font-semibold group-hover:text-brand-strong">{title}</span>
              <span className="mt-1 text-ink-muted">{description}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-10 max-w-2xl">
        <h3 className="text-lg font-semibold">Coming next</h3>
        <p className="mt-1 text-ink-muted">
          {COMING_NEXT.join(", ")}. <Link href={WAITLIST_HREF}>Join the waitlist</Link> to hear when they open.
        </p>
      </div>
    </section>
  );
}
