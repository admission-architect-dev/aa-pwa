import type { ReactNode } from "react";
import clsx from "clsx";

export type StatusTone = "success" | "warning" | "danger" | "neutral";

const TONES: Record<StatusTone, { className: string; symbol: string }> = {
  success: { className: "bg-success-soft text-success", symbol: "✓" },
  warning: { className: "bg-warning-soft text-warning", symbol: "◷" },
  danger: { className: "bg-danger-soft text-danger", symbol: "!" },
  neutral: { className: "bg-neutral-soft text-neutral", symbol: "•" },
};

type StatusPillProps = {
  tone: StatusTone;
  /** The status word. Always required: status is never shown by colour alone. */
  children: ReactNode;
  className?: string;
};

export function StatusPill({ tone, children, className }: StatusPillProps) {
  const { className: toneClass, symbol } = TONES[tone];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.8125rem] font-bold whitespace-nowrap", toneClass, className)}>
      <span aria-hidden="true">{symbol}</span>
      {children}
    </span>
  );
}
