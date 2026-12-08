import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Decorative mark shown before the title (e.g. Archie's). */
  icon?: ReactNode;
};

export function PageHeader({ title, description, actions, icon }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="flex items-center gap-3 text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]">
          {icon}
          {title}
        </h1>
        {description ? (
          <p className="mt-2 text-base text-ink-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 gap-3">{actions}</div> : null}
    </header>
  );
}
