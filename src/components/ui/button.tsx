import type { ButtonHTMLAttributes } from "react";
import clsx from "clsx";

/**
 * primary: navy on light backgrounds. secondary: outline on light backgrounds.
 * ghost: quiet text button. gold: gold on navy panels (highlight action).
 * inverse: white on navy or photo backgrounds. outline-inverse: white outline on navy or photos.
 */
type ButtonVariant = "primary" | "secondary" | "ghost" | "gold" | "inverse" | "outline-inverse";
type ButtonSize = "md" | "lg";

type ButtonStyleOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-brand text-on-brand hover:bg-brand-strong",
  secondary: "border border-line-strong bg-surface text-brand hover:border-brand hover:bg-canvas",
  ghost: "text-brand hover:bg-brand-soft",
  gold: "bg-accent text-brand hover:brightness-105",
  inverse: "bg-surface text-brand hover:bg-brand-soft",
  "outline-inverse": "border border-white/50 text-on-brand hover:border-white hover:bg-white/10",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-11 px-5 text-[0.9375rem]",
  lg: "min-h-13 px-6 text-base",
};

/**
 * Shared button look. Use it on <button> through <Button>, and on
 * next/link <Link> directly when an action navigates to another page.
 * Every size is at least 44 px tall (touch target).
 */
export function buttonClassName({
  variant = "primary",
  size = "md",
}: ButtonStyleOptions = {}): string {
  return clsx(
    "inline-flex items-center justify-center gap-2 rounded-control font-bold no-underline transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-60",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyleOptions;

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(buttonClassName({ variant, size }), className)}
      {...props}
    />
  );
}
