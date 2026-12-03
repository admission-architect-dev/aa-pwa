import type { ReactNode } from "react";

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section
      aria-label={title}
      className="mt-8 rounded-[22px] border border-dashed border-line-strong bg-surface px-6 py-12 text-center"
    >
      <h2 className="text-lg font-extrabold text-brand">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-ink-muted">{description}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </section>
  );
}
