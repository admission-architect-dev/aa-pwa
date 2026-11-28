import {
  Briefcase,
  Compass,
  FolderLock,
  GraduationCap,
  ListChecks,
  type LucideIcon,
  Mic,
  NotebookPen,
  Sparkles,
  Users,
} from "lucide-react";

type Feature = {
  title: string;
  description: string;
  icon: LucideIcon;
};

/**
 * What a free account opens today (owner request 2026-11-28, R95). Only modules that are built
 * and reachable from the student portal (the AI assistant has its own free card below); no links, because each one needs a sign-in.
 */
const FEATURES: readonly Feature[] = [
  { title: "Career test", description: "Find the subjects and careers that suit your interests.", icon: Compass },
  { title: "University finder", description: "Search universities and courses and save a shortlist.", icon: GraduationCap },
  { title: "Mock tests", description: "Timed practice papers for IELTS, GRE, GMAT, SAT, LNAT and UCAT, with AI feedback on essays.", icon: NotebookPen },
  { title: "AI tutor", description: "Practice questions with worked explanations, and answers to your test-prep questions.", icon: Sparkles },
  { title: "IELTS Speaking practice", description: "Record your answers and get an estimated band with tips.", icon: Mic },
  { title: "Mentorship", description: "Book one-to-one video sessions with our mentors.", icon: Users },
  { title: "Documents and applications", description: "Keep your documents safe and track every application in one place.", icon: FolderLock },
  { title: "Virtual internships", description: "Join internship programmes and earn a certificate anyone can check.", icon: Briefcase },
  { title: "Services", description: "Ask our team for help with a step and get a quote first.", icon: ListChecks },
];

export function HomeCapabilities() {
  return (
    <section aria-labelledby="home-capabilities-title" className="mx-auto max-w-content px-4 py-16 sm:px-6">
      <div className="max-w-2xl">
        <h2 id="home-capabilities-title" className="text-3xl font-bold tracking-tight">
          Everything for your application, in one account
        </h2>
        <p className="mt-3 text-lg text-ink-muted">
          From choosing a course to sending your applications, each step has a tool and a person to help.
        </p>
      </div>
      <ul className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ title, description, icon: Icon }) => (
          <li key={title} className="flex gap-4">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-strong">
              <Icon className="size-5" />
            </span>
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="mt-1 block text-ink-muted">{description}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
