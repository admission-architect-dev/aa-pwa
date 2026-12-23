"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ArchieMark } from "@/components/brand/archie-mark";

import { AssistantChat } from "./assistant-chat";

export const ARCHIE_NAME = "Archie, your AI guide";

/** The assistant pages already are the chat, so the button isn't shown there. */
export function archieButtonShownOn(pathname: string): boolean {
  // Not during a timed test: the button would cover it, and Archie could help with the answers.
  return !["/assistant", "/ai-assistant", "/mock-tests/attempts"].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * Where the button sits. On portal phones it clears the bottom tab bar (4.25rem plus the
 * safe area) with a 1rem gap; from the large breakpoint there's no tab bar.
 */
export const ARCHIE_POSITION = {
  public: "right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:right-6 sm:bottom-6",
  portal: "right-4 bottom-[calc(4.25rem+1rem+env(safe-area-inset-bottom))] sm:right-6 lg:bottom-6",
} as const;

type ArchieButtonProps = {
  placement: keyof typeof ARCHIE_POSITION;
  /** Anyone signed in (as on /assistant). */
  signedIn: boolean;
  /** Students and parents: the /ai-assistant chat, saved to their history. */
  saveHistory: boolean;
  retentionMonths: number;
};

/**
 * "Ask Archie": a gold button that opens the assistant in a side panel. It never opens by
 * itself. The panel is a modal <dialog>: Escape closes it, focus stays inside it while it's
 * open and returns to the button afterwards. The chat is mounted on first open and kept, so
 * closing and reopening keeps the conversation.
 */
export function ArchieButton({ placement, signedIn, saveHistory, retentionMonths }: ArchieButtonProps) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Moving to another page closes the panel (state adjusted during render, not in an effect).
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
    // The page behind doesn't scroll while the panel is open.
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  if (!archieButtonShownOn(pathname)) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Ask Archie"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        className={`group fixed z-40 inline-flex size-15 items-center justify-center rounded-full bg-accent shadow-[0_8px_24px_rgba(15,49,82,0.28)] hover:brightness-105 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand ${ARCHIE_POSITION[placement]}`}
      >
        <ArchieMark size={34} tone="onGold" />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-full mr-3 -translate-y-1/2 rounded-full bg-brand px-3 py-1.5 text-sm font-bold whitespace-nowrap text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
        >
          Ask Archie
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="archie-title"
        onClose={() => setOpen(false)}
        className="m-0 ml-auto h-dvh max-h-none w-full max-w-none bg-surface p-0 text-ink backdrop:bg-ink/40 sm:w-[30rem] sm:border-l sm:border-line motion-safe:transition-transform motion-safe:duration-300 motion-safe:starting:open:translate-x-full"
      >
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <ArchieMark size={36} tone="navy" className="shrink-0" />
              <div className="min-w-0">
                <h2 id="archie-title" className="text-lg leading-tight font-extrabold text-brand">
                  {ARCHIE_NAME}
                </h2>
                <p className="text-sm text-ink-muted">An AI assistant, not a person.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Archie"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-2xl leading-none text-brand hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            {mounted ? <AssistantChat signedIn={signedIn} saveHistory={saveHistory} retentionMonths={retentionMonths} /> : null}
          </div>
        </div>
      </dialog>
    </>
  );
}
