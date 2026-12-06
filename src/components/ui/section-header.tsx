import type { ReactNode } from "react";
import clsx from "clsx";

type SectionHeaderProps = {
  /** id of the heading, for the section's aria-labelledby. */
  id: string;
  eyebrow: string;
  title: ReactNode;
  as?: "h1" | "h2";
  intro?: ReactNode;
  tone?: "light" | "dark";
  /** Optional link or button shown beside the heading from the small breakpoint. */
  action?: ReactNode;
  className?: string;
};

/** Gold eyebrow label above a navy heading, as used by every home and marketing section. */
export function SectionHeader({ id, eyebrow, title, as: Heading = "h2", intro, tone = "light", action, className }: SectionHeaderProps) {
  const dark = tone === "dark";
  return (
    <div className={clsx("flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="flex max-w-2xl flex-col gap-3">
        <p className={clsx("text-[0.8125rem] font-bold tracking-[0.14em] uppercase", dark ? "text-accent" : "text-gold-ink")}>{eyebrow}</p>
        <Heading
          id={id}
          className={clsx(
            "text-[1.875rem] leading-[1.15] font-extrabold tracking-[-0.02em] text-balance sm:text-[2.375rem]",
            dark ? "text-on-brand" : "text-brand",
          )}
        >
          {title}
        </Heading>
        {intro ? <p className={clsx("text-[1.0625rem] leading-relaxed", dark ? "text-on-brand-muted" : "text-ink-muted")}>{intro}</p> : null}
      </div>
      {action}
    </div>
  );
}
