"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { StartTestButton } from "./test-runner";

/**
 * Before a test with Listening: a short neutral sound, so nobody loses test time to
 * a muted phone. The clock starts only when the student says they heard it.
 */
export function SoundCheckStart({ formId, label }: { formId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "playing" | "heard" | "failed">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  if (!open) return <Button onClick={() => setOpen(true)}>{label}</Button>;

  function play() {
    const element = (audio.current ??= new Audio("/sounds/sound-check.wav"));
    element.currentTime = 0;
    element.onended = () => setState("heard");
    setState("playing");
    element.play().catch(() => setState("failed"));
  }

  return (
    <div className="rounded-card border border-line-strong bg-canvas p-4">
      <h3 className="font-bold">Check your sound first</h3>
      <p className="mt-1">Play the test sound. You should hear two soft notes. Your time hasn&apos;t started.</p>
      <div className="mt-3"><Button variant="secondary" disabled={state === "playing"} onClick={play}>{state === "idle" ? "Play the test sound" : state === "playing" ? "Playing…" : "Play it again"}</Button></div>
      <div role="status">
        {state === "failed" ? <p className="mt-3 font-semibold text-danger">The sound didn&apos;t play. Check your connection and try again.</p> : null}
        {state === "heard" ? <p className="mt-3">Heard nothing? Turn the volume up, turn silent mode off, or plug in your headphones, then play it again.</p> : null}
      </div>
      {state === "heard" ? <div className="mt-3"><StartTestButton formId={formId} label="I heard it, start the test" /></div> : null}
    </div>
  );
}
