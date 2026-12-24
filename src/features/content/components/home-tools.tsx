import { Briefcase, FileText, type LucideIcon, MessageCircle, Mic, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import clsx from "clsx";

import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";

import { VIRTUAL_INTERNSHIPS_PATH } from "../constants/services";

type Tool = { title: string; text: string; icon: LucideIcon; tone?: "gold"; href?: string };

/** Tools inside a free account (no links where a sign-in is needed). Copy from A-Home. */
const TOOLS: readonly Tool[] = [
  { title: "Archie, your AI guide", text: "Answers from our published guides, with a counsellor one click away.", icon: MessageCircle },
  { title: "IELTS & test prep", text: "Speaking practice and an AI tutor, with estimated scores and feedback.", icon: Mic },
  { title: "Document vault", text: "Upload once, private by default, approved by your counsellor.", icon: FileText },
  { title: "Virtual internships", text: "Four-week supervised projects for ages 13 to 18, with a certificate.", icon: Briefcase, tone: "gold", href: VIRTUAL_INTERNSHIPS_PATH },
];

/** Example rows in the finder card. Placeholders until real examples are approved. */
const FINDER_EXAMPLES = [
  { course: "UK · MSc Data Science", fit: "Target", className: "text-accent" },
  { course: "Canada · MSc Business Analytics", fit: "Safe", className: "text-[#9FD3B4]" },
] as const;

type HomeToolsProps = {
  /** The live "Try it free" cards, streamed in under the tools. */
  children?: ReactNode;
};

export function HomeTools({ children }: HomeToolsProps) {
  return (
    <section aria-labelledby="home-tools-title" className="border-t border-line bg-canvas">
      <div className="mx-auto flex max-w-content flex-col gap-10 px-4 py-16 sm:px-6 md:py-22">
        <SectionHeader id="home-tools-title" eyebrow="Everything in one app" title="Tools that do the heavy lifting." />
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-5">
          <Card as="li" tone="navy" className="flex min-h-[380px] flex-col justify-between gap-7 rounded-[24px] p-6 sm:p-8 md:row-span-2">
            <div className="flex flex-col gap-3">
              <Search aria-hidden="true" className="size-8 text-accent" strokeWidth={1.8} />
              <h3 className="text-[1.625rem] font-extrabold">University finder</h3>
              <p className="leading-relaxed text-on-brand-muted">
                Matches from our checked course list, each explained as Reach, Target or Safe, with fees and intakes side by side.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 rounded-2xl bg-white/8 p-4 text-sm">
              <p className="text-xs font-bold tracking-[0.08em] text-on-brand-muted uppercase">Example</p>
              {FINDER_EXAMPLES.map((row) => (
                <p key={row.course} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
                  <span>{row.course}</span>
                  <span className={clsx("font-bold", row.className)}>{row.fit}</span>
                </p>
              ))}
            </div>
          </Card>
          {TOOLS.map(({ title, text, icon: Icon, tone, href }) => (
            <Card key={title} as="li" tone={tone ?? "default"} className="relative flex flex-col gap-2.5 rounded-[24px] p-6 sm:p-7">
              <Icon aria-hidden="true" className={clsx("size-7", tone === "gold" ? "text-gold-ink" : "text-link")} strokeWidth={1.8} />
              <h3 className="text-xl font-bold text-brand">
                {href ? (
                  // The link covers the whole card.
                  <Link href={href} className="text-brand no-underline after:absolute after:inset-0 after:rounded-[24px] hover:underline">
                    {title}
                    <span aria-hidden="true" className="text-gold-ink">
                      {" "}
                      →
                    </span>
                  </Link>
                ) : (
                  title
                )}
              </h3>
              <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{text}</p>
            </Card>
          ))}
        </ul>
        {children}
      </div>
    </section>
  );
}
