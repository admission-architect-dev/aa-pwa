"use client";

import { type MouseEvent, type ReactNode, useId, useRef } from "react";
import clsx from "clsx";

import { buttonClassName } from "@/components/ui/button";

type ScrollLinkProps = {
  /** The id of a section on this page. Give that section tabIndex={-1} so focus can move to it. */
  target: string;
  variant?: "primary" | "secondary";
  size?: "md" | "lg";
  className?: string;
  children: ReactNode;
};

/** A link to a section on the same page. It works without JavaScript; with it, the page scrolls smoothly unless the visitor prefers reduced motion. */
export function ScrollLink({ target, variant, size = "lg", className, children }: ScrollLinkProps) {
  function scroll(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById(target);
    if (!section) return;
    event.preventDefault();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    section.focus({ preventScroll: true });
  }
  return (
    <a href={`#${target}`} onClick={scroll} className={clsx(buttonClassName({ variant, size }), className)}>
      {children}
    </a>
  );
}

type EnrolDialogProps = {
  /** The button that opens the dialog. */
  label: string;
  title: string;
  /** The ready message, shown so the student knows what will be sent. */
  message: string;
  whatsappHref: string;
  contactHref: string;
};

/**
 * "Enrol now" / "Talk to a consultant". A modal <dialog>: Escape closes it, focus stays inside
 * while it's open and returns to the button afterwards. It takes no payment and has no form.
 */
export function EnrolDialog({ label, title, message, whatsappHref, contactHref }: EnrolDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className={clsx(buttonClassName({ variant: "gold", size: "lg" }), "shrink-0")}>
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // A click on the backdrop lands on the dialog itself, not on its content.
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[500px] overflow-y-auto overscroll-contain rounded-[24px] bg-surface p-0 text-ink shadow-[0_30px_80px_rgba(11,37,64,0.4)] backdrop:bg-brand-strong/60"
      >
        <div className="flex flex-col gap-4 p-6 sm:p-7">
          <h2 id={titleId} className="text-[1.5625rem] leading-tight font-extrabold tracking-[-0.02em] text-balance text-brand">
            {title}
          </h2>
          <p className="leading-relaxed text-ink-muted">
            Message a consultant on WhatsApp. They answer your questions, confirm the class dates and agree how to pay. <strong>No payment is taken on this website.</strong>
          </p>
          <p className="leading-relaxed">
            <strong>Under 18?</strong> Please ask a parent or guardian to send this message.
          </p>
          <p className="rounded-[14px] border border-line bg-canvas p-3.5 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">{message}</p>
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={buttonClassName({ size: "lg" })}>
            Message us on WhatsApp
          </a>
          <a href={contactHref} target="_blank" rel="noopener" className={buttonClassName({ variant: "secondary", size: "lg" })}>
            Use the contact form instead
          </a>
          <button type="button" onClick={close} className={buttonClassName({ variant: "ghost", size: "lg" })}>
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
