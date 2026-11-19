import Link from "next/link";
import {
  Calculator,
  FileText,
  GraduationCap,
  MessagesSquare,
  Mic,
  NotebookPen,
  type LucideIcon,
} from "lucide-react";

type Capability = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

const CAPABILITIES: readonly Capability[] = [
  {
    title: "University finder",
    description: "Search and filter universities, then build your shortlist.",
    href: "/university-finder",
    icon: GraduationCap,
  },
  {
    title: "Cost calculator",
    description: "Estimate your monthly living costs before you apply.",
    href: "/cost-calculator",
    icon: Calculator,
  },
  {
    title: "Mock tests",
    description: "Practise under real test conditions and review your results.",
    href: "/mock-tests",
    icon: NotebookPen,
  },
  {
    title: "Speaking practice",
    description: "Record your answers and get AI feedback on your speaking.",
    href: "/speaking",
    icon: Mic,
  },
  {
    title: "Document vault",
    description: "Keep every application document in one place and track its status.",
    href: "/documents",
    icon: FileText,
  },
  {
    title: "Mentorship",
    description: "Book one-to-one sessions with mentors who know the process.",
    href: "/mentorship",
    icon: MessagesSquare,
  },
];

export function HomeCapabilities() {
  return (
    <section
      aria-labelledby="home-capabilities-title"
      className="mx-auto max-w-content px-4 py-16 sm:px-6"
    >
      <div className="max-w-2xl">
        <h2 id="home-capabilities-title" className="text-3xl font-bold tracking-tight">
          Everything your application needs
        </h2>
        <p className="mt-3 text-lg text-ink-muted">
          Each tool works on its own, and together they keep your whole plan in one place.
        </p>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CAPABILITIES.map(({ title, description, href, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-card border border-line bg-surface p-6 no-underline transition-colors hover:border-brand"
            >
              <span
                aria-hidden="true"
                className="grid size-11 place-items-center rounded-lg bg-brand-soft text-brand-strong"
              >
                <Icon className="size-5" />
              </span>
              <span className="mt-4 text-lg font-semibold group-hover:text-brand-strong">
                {title}
              </span>
              <span className="mt-1 text-ink-muted">{description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
