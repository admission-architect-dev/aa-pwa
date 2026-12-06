import type { ReactNode } from "react";
import clsx from "clsx";

type CardTone = "default" | "navy" | "gold" | "mist";

const TONE_CLASSES: Record<CardTone, string> = {
  default: "border border-line bg-surface text-ink",
  navy: "bg-brand text-on-brand",
  gold: "border border-accent-line bg-accent-soft text-ink",
  mist: "border border-line bg-canvas text-ink",
};

type CardProps = {
  tone?: CardTone;
  as?: "div" | "li" | "article" | "section";
  className?: string;
  children: ReactNode;
};

/** Rounded content panel. Padding is left to the caller (cards vary from 16 to 32 px). */
export function Card({ tone = "default", as: Tag = "div", className, children }: CardProps) {
  return <Tag className={clsx("rounded-card", TONE_CLASSES[tone], className)}>{children}</Tag>;
}
