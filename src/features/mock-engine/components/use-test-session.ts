"use client";

import { useRouter } from "next/navigation";
import { type ClipboardEvent, useCallback, useEffect, useRef, useState, useTransition } from "react";

import { finishMockSection, recordMockIntegrity, saveMockAnswers } from "../server/actions";
import type { CandidateView } from "../server/attempts";
import type { AnswerValue } from "./question-field";

export type RunningView = CandidateView & { current: NonNullable<CandidateView["current"]> };

const KEEP_AND_RETRY: ReadonlySet<string> = new Set(["RATE_LIMITED", "INTERNAL_ERROR", "DEPENDENCY_UNAVAILABLE", "UNAUTHENTICATED"]);

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** MOCK-04: sequence numbers grow with time, so a later edit always wins (also across reloads). Only called from input events. */
const nextSeq = () => Date.now();

/**
 * One running section of a timed test (SRD 4.8), without its layout. The server
 * owns the deadline; this timer only displays it. Answers save on change and
 * every 15 seconds; failed saves are kept on the device and retried when the
 * connection returns (step 8).
 */
export function useTestSession(view: RunningView, options: { blockPaste?: boolean } = {}) {
  const router = useRouter();
  const current = view.current;
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => Object.fromEntries(Object.entries(current.answers).map(([id, answer]) => [id, answer.value])));
  const storageKey = `mock-pending:${view.attemptId}`;
  const pending = useRef(new Map<string, { value: AnswerValue; seq: number }>());
  const persist = useCallback(() => {
    try {
      if (pending.current.size === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify([...pending.current.entries()]));
    } catch {
      // Private windows or full storage: the in-memory queue still retries.
    }
  }, [storageKey]);
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [error, setError] = useState<string | null>(null);
  const [finishing, startFinish] = useTransition();
  const [offset] = useState(() => Date.parse(current.serverNow) - Date.now());
  const deadline = Date.parse(current.deadlineAt);
  const [now, setNow] = useState(() => Date.now() + offset);

  const flush = useCallback(async () => {
    if (pending.current.size === 0) return;
    setStatus("saving");
    const batch = [...pending.current.entries()].slice(0, 100);
    try {
      const result = await saveMockAnswers({ attemptId: view.attemptId, answers: batch.map(([questionId, entry]) => ({ questionId, value: entry.value, seq: entry.seq })) });
      if (!result.ok) {
        if (result.error.code === "SECTION_CLOSED") {
          pending.current.clear();
          persist();
          router.refresh();
          return;
        }
        setError(result.error.message);
        // A busy server or an expired sign-in: keep the answers and try again later.
        if (KEEP_AND_RETRY.has(result.error.code)) {
          setStatus("saving");
          return;
        }
      } else {
        setError(null);
      }
      // Only drop what was sent and hasn't changed since.
      for (const [questionId, entry] of batch) if (pending.current.get(questionId)?.seq === entry.seq) pending.current.delete(questionId);
      persist();
    } catch {
      setStatus("offline");
      return;
    }
    setStatus(pending.current.size === 0 ? "saved" : "saving");
  }, [persist, router, view.attemptId]);

  // Answers left from a closed tab or a lost connection are sent once on load.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (!stored) return;
      const inSection = new Set(current.questions.map((question) => question.id));
      for (const [questionId, entry] of JSON.parse(stored) as [string, { value: AnswerValue; seq: number }][]) {
        // Left over from an earlier section, or older than what the server already has.
        if (!inSection.has(questionId) || entry.seq <= (current.answers[questionId]?.seq ?? 0)) continue;
        if (!pending.current.has(questionId)) pending.current.set(questionId, entry);
      }
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      // Show them too, so the student sees what they typed.
      const kept = [...pending.current.entries()].map(([questionId, entry]) => [questionId, entry.value] as const);
      if (kept.length > 0) setAnswers((previous) => ({ ...previous, ...Object.fromEntries(kept) }));
      persist();
      void flush();
    }, 0);
    return () => clearTimeout(timer);
  }, [current.answers, current.questions, flush, persist, storageKey]);

  // Timer (display only) and the 15-second autosave.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now() + offset), 1000);
    const save = setInterval(() => void flush(), 15_000);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      clearInterval(tick);
      clearInterval(save);
      window.removeEventListener("online", online);
    };
  }, [flush, offset]);

  // When time is up, the server has closed the section: reload to get the next one.
  useEffect(() => {
    // Offline, a reload would only lose the page: wait for the connection.
    if (now > deadline + 6_000 && navigator.onLine) {
      void flush().then(() => router.refresh());
    }
  }, [now, deadline, flush, router]);

  // A practice test's clock runs straight on, so its next section opens as soon as this one ends.
  const timedOut = useRef(false);
  useEffect(() => {
    if (!view.beta || timedOut.current || now < deadline || !navigator.onLine) return;
    timedOut.current = true;
    void flush()
      .then(() => finishMockSection({ attemptId: view.attemptId, section: current.index }))
      .catch(() => null)
      .then(() => router.refresh());
  }, [now, deadline, flush, router, view.attemptId, view.beta, current.index]);

  // MOCK-09: leaving the tab is reported (not blocked).
  useEffect(() => {
    let last = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && Date.now() - last > 30_000) {
        last = Date.now();
        void recordMockIntegrity({ attemptId: view.attemptId, type: "tab_hidden", detail: current.title });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [current.title, view.attemptId]);

  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  function change(questionId: string, value: AnswerValue) {
    setAnswers((previous) => ({ ...previous, [questionId]: value }));
    pending.current.set(questionId, { value, seq: nextSeq() });
    persist();
    setStatus("saving");
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void flush(), 800);
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const length = event.clipboardData.getData("text").length;
    if (options.blockPaste) event.preventDefault();
    if (length > 20) void recordMockIntegrity({ attemptId: view.attemptId, type: "paste", detail: `${length} characters pasted` });
  }

  function finish() {
    startFinish(async () => {
      await flush();
      if (pending.current.size > 0) {
        setError("Some answers haven't been saved yet. Check your internet connection and try again.");
        return;
      }
      try {
        const result = await finishMockSection({ attemptId: view.attemptId, section: current.index });
        if (!result.ok) setError(result.error.message);
        router.refresh();
      } catch {
        setError("We couldn't reach our server. Check your internet connection and try again.");
      }
    });
  }

  return { answers, change, onPaste, status, error, finish, finishing, remaining: deadline - now };
}
