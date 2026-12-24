"use client";

import { useEffect, useRef, useState } from "react";

import { reportMockAudio } from "../server/actions";
import type { CandidateStimulus } from "../server/attempts";

export type Track = {
  /** ready: not started; stopped: started, then cut off (it can carry on); played: finished. */
  state: "ready" | "loading" | "playing" | "stopped" | "played";
  position: number;
  duration: number | null;
  problem: string | null;
};

const REPORT_EVERY_SECONDS = 5;
const START_TIMEOUT_MS = 25_000;
const NOT_STARTED = "The recording didn't start, so it doesn't count as played. Check your connection and try again.";
const CUT_OFF = "The recording stopped. Carry on from the same place.";

function startSound(element: HTMLAudioElement, src: string): Promise<void> {
  element.preload = "auto";
  element.src = src;
  return element.play();
}

/**
 * Listening recordings, as in the real test: one Play button, no pause or rewind,
 * and one recording at a time. A recording counts as played only when the browser
 * really starts it, and the server decides (see mock.media and mock.audio-event).
 *
 * `play()` runs inside the click with no waiting before it, because Safari on
 * iPhone only allows sound that starts directly from a tap.
 */
export function useListening(attemptId: string, stimuli: readonly CandidateStimulus[]) {
  const [tracks, setTracks] = useState<Record<string, Track>>(() =>
    Object.fromEntries(stimuli.flatMap(({ id, audio }) => (audio ? [[id, { state: audio.state === "started" ? "stopped" : audio.state, position: audio.position, duration: null, problem: null } satisfies Track]] : []))),
  );
  const player = useRef<{ element: HTMLAudioElement; id: string | null; release: () => void } | null>(null);
  const activeId = Object.keys(tracks).find((id) => tracks[id]?.state === "loading" || tracks[id]?.state === "playing") ?? null;

  useEffect(
    () => () => {
      player.current?.release();
      player.current?.element.pause();
      player.current = null;
    },
    [],
  );

  function play(id: string) {
    const track = tracks[id];
    if (!track || track.state === "played" || activeId) return;
    const update = (change: Partial<Track>) => setTracks((previous) => ({ ...previous, [id]: { ...previous[id]!, ...change } }));
    const element = player.current?.element ?? new Audio();
    player.current?.release();

    const pressId = crypto.randomUUID();
    const from = track.position;
    const startedBefore = track.state === "stopped";
    let started = false;
    let lastReport = from;
    let over = false;
    // Reported again with the next one if the connection drops, so a lost report doesn't matter.
    const report = (event: "playing" | "ended", position: number) => reportMockAudio({ attemptId, stimulusId: id, play: pressId, event, position }).catch(() => null);
    const stop = (change: Partial<Track>) => {
      if (over) return;
      over = true;
      release();
      element.pause();
      update(change);
    };
    const fail = () => stop(started || startedBefore ? { state: "stopped", problem: CUT_OFF } : { state: "ready", problem: NOT_STARTED });
    const timer = setTimeout(() => {
      if (!started) fail();
    }, START_TIMEOUT_MS);

    const handlers: Partial<Record<keyof HTMLMediaElementEventMap, () => void>> = {
      loadedmetadata: () => {
        if (from > 0) element.currentTime = from;
      },
      playing: () => {
        clearTimeout(timer);
        if (!started) void report("playing", from);
        started = true;
        update({ state: "playing", problem: null });
      },
      timeupdate: () => {
        const position = element.currentTime;
        if (!started || position < from) return;
        update({ position, duration: Number.isFinite(element.duration) ? element.duration : null });
        if (position - lastReport >= REPORT_EVERY_SECONDS) {
          lastReport = position;
          void report("playing", position);
        }
      },
      // A phone call, a headset button or the lock screen can pause it: there's no pause in this test, so it goes on.
      pause: () => {
        if (!over && started && !element.ended) element.play().catch(fail);
      },
      ended: () => {
        const end = Math.max(element.currentTime, lastReport);
        stop({ state: "played", position: end, problem: null });
        void report("ended", end).then((result) => (result?.ok ? null : setTimeout(() => void report("ended", end), 5_000)));
      },
      error: fail,
    };
    const release = () => {
      clearTimeout(timer);
      for (const [name, handler] of Object.entries(handlers)) element.removeEventListener(name, handler);
    };
    for (const [name, handler] of Object.entries(handlers)) element.addEventListener(name, handler);
    player.current = { element, id, release };

    // No seeking or pausing from the lock screen or a headset either.
    if ("mediaSession" in navigator) {
      for (const action of ["pause", "seekbackward", "seekforward", "seekto", "previoustrack"] as const) {
        try {
          navigator.mediaSession.setActionHandler(action, () => undefined);
        } catch {
          // This browser doesn't have that button.
        }
      }
    }

    update({ state: "loading", problem: null });
    startSound(element, `/api/v1/mock/media?${new URLSearchParams({ attemptId, stimulusId: id, play: pressId })}`).catch(fail);
  }

  return { tracks, activeId, play };
}
