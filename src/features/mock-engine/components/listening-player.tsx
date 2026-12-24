"use client";

import { Button } from "@/components/ui/button";

import type { CandidateStimulus } from "../server/attempts";
import { formatRemaining } from "./use-test-session";
import type { Track } from "./use-listening";

const clock = (seconds: number) => formatRemaining(seconds * 1000);

/** One Listening part: what to expect, one Play button and how far it is. No pause, rewind or download. */
export function ListeningPlayer({ stimulus, track, busy, onPlay }: { stimulus: CandidateStimulus; track: Track; busy: boolean; onPlay: () => void }) {
  const { state, position, duration, problem } = track;
  const share = state === "played" ? 100 : duration ? Math.min(100, (position / duration) * 100) : 0;
  const status =
    problem ??
    (state === "loading"
      ? "Loading the recording…"
      : state === "playing"
        ? "Playing. You can answer while you listen."
        : state === "played"
          ? "You've heard this recording. It plays once, as in the real test."
          : state === "stopped"
            ? "This recording had started. It carries on from about the same place."
            : busy
              ? "Another recording is still playing. Wait until it ends."
              : "Read the questions first. You hear the recording once, and you can't pause it.");
  return (
    <div>
      {stimulus.intro ? <p className="mt-2 leading-7">{stimulus.intro}</p> : null}
      <div className="mt-4 rounded-card bg-canvas p-4">
        <Button onClick={onPlay} disabled={busy || state === "loading" || state === "playing" || state === "played"}>
          {state === "loading" ? "Loading…" : state === "playing" ? "Playing" : state === "played" ? "Played" : state === "stopped" ? "Carry on listening" : "Play recording"}
        </Button>
        <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-brand" style={{ width: `${share}%` }} />
        </div>
        {duration && state !== "played" ? <p className="mt-1 text-sm text-ink-muted tabular-nums">{clock(position)} of {clock(duration)}</p> : null}
        <p role="status" className={problem ? "mt-2 font-semibold text-danger" : "mt-2 text-ink-muted"}>{status}</p>
      </div>
    </div>
  );
}
