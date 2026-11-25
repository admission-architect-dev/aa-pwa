"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { RUN_TIMEOUT_MS } from "../constants";
import type { RoomView } from "../server/lab";
import { answerLabPoll, createLabPoll, joinLabSession, moderateLab, readLabRoom, saveLabPractice, sendLabChat, sendLabOp } from "../server/actions";

type RunResult = { status: "ok" | "error" | "timeout"; text: string };

/** LAB-05: runs code in a Web Worker (Pyodide for Python), stopped after 10 seconds. */
function runInWorker(language: string, code: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const worker = new Worker(language === "python" ? "/workers/python-runner.js" : "/workers/js-runner.js");
    const runId = crypto.randomUUID();
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ status: "timeout", text: `Stopped after ${RUN_TIMEOUT_MS / 1000} seconds. Check for an endless loop.` });
    }, RUN_TIMEOUT_MS + (language === "python" ? 20_000 : 0));
    worker.onmessage = (event: MessageEvent<{ type: string; runId?: string; status?: RunResult["status"]; text?: string }>) => {
      if (event.data.type === "ready") worker.postMessage({ runId, code });
      if (event.data.type === "result" && event.data.runId === runId) {
        clearTimeout(timer);
        worker.terminate();
        resolve({ status: event.data.status ?? "error", text: event.data.text ?? "" });
      }
    };
    worker.onerror = () => {
      clearTimeout(timer);
      worker.terminate();
      resolve({ status: "error", text: "The code runner couldn't start. Check your connection." });
    };
  });
}

export function LabRoom({ sessionId }: { sessionId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [draft, setDraft] = useState("");
  const [practice, setPractice] = useState("");
  const [localOutput, setLocalOutput] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [, startTransition] = useTransition();
  const editing = useRef(false);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const practiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const join = useCallback(async () => {
    const result = await joinLabSession({ sessionId });
    if (!result.ok) return setError(result.error.message);
    setToken(result.data.token);
    setError(null);
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    void joinLabSession({ sessionId }).then((result) => {
      if (cancelled) return;
      if (result.ok) setToken(result.data.token);
      else setError(result.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // Poll the room. The server's copy wins unless this person is mid-edit.
  useEffect(() => {
    if (!token) return;
    let stopped = false;
    const tick = async () => {
      const result = await readLabRoom({ sessionId, token });
      if (stopped) return;
      if (!result.ok) {
        if (result.error.code === "UNAUTHENTICATED") {
          setToken(null);
          void join();
        } else setError(result.error.message);
        return;
      }
      setRoom(result.data);
      if (!editing.current) setDraft(result.data.state.code);
      if (result.data.practice.mine !== null && !practiceTimer.current) setPractice((current) => (current === "" ? (result.data.practice.mine ?? "") : current));
    };
    void tick();
    const interval = setInterval(() => void tick(), 1500);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [token, sessionId, join]);

  const sendOp = useCallback(
    async (op: Record<string, unknown>) => {
      if (!token) return false;
      const result = await sendLabOp({ sessionId, token, op });
      if (!result.ok) {
        setError(result.error.message);
        return false;
      }
      setError(null);
      setRoom((current) => (current ? { ...current, state: result.data.state } : current));
      return true;
    },
    [sessionId, token],
  );

  function onCodeChange(value: string) {
    setDraft(value);
    editing.current = true;
    if (sendTimer.current) clearTimeout(sendTimer.current);
    sendTimer.current = setTimeout(async () => {
      const version = (room?.state.version ?? 0) + 1;
      const ok = await sendOp({ t: "code", v: version, code: value });
      editing.current = false;
      // Refused (no keyboard, or someone else wrote first): show the server's copy again.
      if (!ok && room) setDraft(room.state.code);
    }, 400);
  }

  function onPracticeChange(value: string) {
    setPractice(value);
    if (practiceTimer.current) clearTimeout(practiceTimer.current);
    practiceTimer.current = setTimeout(() => {
      practiceTimer.current = null;
      if (token) void saveLabPractice({ sessionId, token, code: value });
    }, 600);
  }

  async function run(code: string, share: boolean) {
    if (!room) return;
    setRunning(true);
    const result = await runInWorker(room.language, code);
    setRunning(false);
    if (share) {
      if (!(await sendOp({ t: "output", output: { runId: crypto.randomUUID(), status: result.status, text: result.text } }))) setLocalOutput(result);
    } else setLocalOutput(result);
  }

  if (!room) {
    return (
      <div className="mt-6 flex flex-col gap-3">
        {error ? <FormAlert tone="error">{error}</FormAlert> : <p className="text-ink-muted">Joining the session…</p>}
        {error ? (
          <div>
            <Button type="button" variant="secondary" onClick={() => void join()}>
              Try again
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  const { state, me } = room;
  const practiceMode = state.mode === "practice";
  const driverName = state.driverId ? (room.people.find((person) => person.id === state.driverId)?.name ?? "a student") : "the instructor";
  const openPoll = room.polls.find((poll) => poll.open);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="flex flex-col gap-4">
        {error ? <FormAlert tone="error">{error}</FormAlert> : null}
        {room.status !== "live" ? <FormAlert tone="error">{room.status === "ended" ? "This session has ended." : "Waiting for the instructor to start."}</FormAlert> : null}
        {room.meetingUrl ? (
          <p className="text-sm">
            Video:{" "}
            <a href={room.meetingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-strong underline">
              join the call in a new window
            </a>
          </p>
        ) : null}
        <p className="text-sm text-ink-muted" aria-live="polite">
          {practiceMode ? "Practice mode: everyone works on their own copy." : me.canEdit ? "You have the keyboard." : `Watching. ${driverName} has the keyboard.`}
        </p>
        {practiceMode && !me.instructor ? (
          <>
            <label htmlFor="practice" className="font-semibold">
              Your copy (only you and the instructor can see it)
            </label>
            <textarea id="practice" value={practice} onChange={(event) => onPracticeChange(event.target.value)} spellCheck={false} rows={18} className="w-full rounded-lg border border-line-strong bg-surface p-3 font-mono text-sm" />
            <div>
              <Button type="button" disabled={running} onClick={() => void run(practice, false)}>
                {running ? "Running…" : "Run my copy"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <label htmlFor="shared" className="font-semibold">
              Shared code ({room.language})
            </label>
            <textarea id="shared" value={draft} readOnly={!me.canEdit} onChange={(event) => onCodeChange(event.target.value)} spellCheck={false} rows={18} className={`w-full rounded-lg border bg-surface p-3 font-mono text-sm ${me.canEdit ? "border-brand" : "border-line"}`} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={running || !me.canEdit || room.status !== "live"} onClick={() => void run(draft, true)}>
                {running ? "Running…" : "Run for everyone"}
              </Button>
              {!me.instructor ? (
                <Button type="button" variant="secondary" onClick={() => void sendOp({ t: "hand", raised: !state.raisedHands.includes(me.id) })}>
                  {state.raisedHands.includes(me.id) ? "Lower hand" : "Raise hand"}
                </Button>
              ) : null}
            </div>
          </>
        )}
        {practiceMode && room.practice.spotlight ? (
          <div className="flex flex-col gap-2">
            <p className="font-semibold">Spotlight: {room.practice.spotlight.name}&apos;s copy</p>
            <pre className="overflow-x-auto rounded-lg border border-line bg-canvas p-3 text-sm">{room.practice.spotlight.code}</pre>
          </div>
        ) : null}
        {state.output || localOutput ? (
          <div className="flex flex-col gap-1">
            <p className="font-semibold">Output {localOutput && !state.output ? "(only you)" : ""}</p>
            <pre className={`max-h-64 overflow-auto rounded-lg border p-3 text-sm ${(localOutput ?? state.output)?.status === "ok" ? "border-line" : "border-danger/50"}`}>{(localOutput ?? state.output)?.text || "(no output)"}</pre>
          </div>
        ) : null}
        {me.instructor ? <InstructorTools room={room} sessionId={sessionId} token={token} sendOp={sendOp} onLoad={(code) => onCodeChange(code)} /> : null}
      </div>
      <aside className="flex flex-col gap-6">
        <section aria-labelledby="people">
          <h2 id="people" className="mb-2 font-semibold">
            Here now ({room.people.length})
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {room.people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-1">
                <span>
                  {person.name}
                  {person.instructor ? " (instructor)" : ""}
                  {state.raisedHands.includes(person.id) ? " ✋" : ""}
                  {state.driverId === person.id ? " ⌨" : ""}
                </span>
                {me.instructor && !person.instructor ? (
                  <span className="flex gap-1">
                    {state.driverId === person.id ? (
                      <button type="button" className="text-xs underline" onClick={() => void sendOp({ t: "control", driverId: null })}>
                        Take back
                      </button>
                    ) : (
                      <button type="button" className="text-xs underline" onClick={() => void sendOp({ t: "control", driverId: person.id })}>
                        Hand over
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-xs text-danger underline"
                      onClick={() =>
                        startTransition(async () => {
                          if (token) await moderateLab({ sessionId, token, action: "remove", userId: person.id });
                        })
                      }
                    >
                      Remove
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
        {openPoll ? <PollBox poll={openPoll} sessionId={sessionId} token={token} /> : null}
        <Chat room={room} sessionId={sessionId} token={token} />
      </aside>
    </div>
  );
}

function PollBox({ poll, sessionId, token }: { poll: RoomView["polls"][number]; sessionId: string; token: string | null }) {
  const [message, setMessage] = useState<string | null>(null);
  const [text, setText] = useState("");
  const answer = async (value: string) => {
    if (!token) return;
    const result = await answerLabPoll({ sessionId, token, pollId: poll.id, answer: value });
    setMessage(result.ok ? "Answer sent." : result.error.message);
  };
  return (
    <section aria-labelledby="poll" className="rounded-card border border-brand/40 bg-brand-soft p-3">
      <h2 id="poll" className="font-semibold">
        {poll.question}
      </h2>
      {poll.myAnswer ? (
        <p className="text-sm">You answered: {poll.myAnswer}</p>
      ) : poll.options.length > 0 ? (
        <div className="mt-2 flex flex-col gap-1">
          {poll.options.map((option) => (
            <Button key={option} type="button" variant="secondary" onClick={() => void answer(option)}>
              {option}
            </Button>
          ))}
        </div>
      ) : (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void answer(text);
          }}
        >
          <input value={text} onChange={(event) => setText(event.target.value)} className={inputClassName()} aria-label="Your answer" />
          <Button type="submit">Send</Button>
        </form>
      )}
      {message ? <p className="mt-1 text-sm">{message}</p> : null}
    </section>
  );
}

function Chat({ room, sessionId, token }: { room: RoomView; sessionId: string; token: string | null }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token || !text.trim()) return;
    const result = await sendLabChat({ sessionId, token, text });
    if (result.ok) {
      setText("");
      setMessage(null);
    } else setMessage(result.error.message);
  }
  return (
    <section aria-labelledby="chat" className="flex flex-col gap-2">
      <h2 id="chat" className="font-semibold">
        Chat {room.chatMuted ? <span className="text-sm font-normal text-ink-muted">(paused)</span> : null}
      </h2>
      <ol className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm" aria-live="polite">
        {room.chat.map((entry) => (
          <li key={entry.id}>
            <span className="font-semibold">{entry.name}:</span> {entry.text}
          </li>
        ))}
      </ol>
      {message ? <FormAlert tone="error">{message}</FormAlert> : null}
      <form onSubmit={(event) => void onSubmit(event)} className="flex gap-2">
        <input value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} aria-label="Message" disabled={room.chatMuted && !room.me.instructor} className={inputClassName()} />
        <Button type="submit" variant="secondary" disabled={room.chatMuted && !room.me.instructor}>
          Send
        </Button>
      </form>
    </section>
  );
}

function InstructorTools({ room, sessionId, token, sendOp, onLoad }: { room: RoomView; sessionId: string; token: string | null; sendOp: (op: Record<string, unknown>) => Promise<boolean>; onLoad: (code: string) => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("");
  const moderate = (action: "mute_chat" | "unmute_chat" | "lock" | "unlock") => token && void moderateLab({ sessionId, token, action });
  return (
    <section aria-labelledby="tools" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <h2 id="tools" className="font-semibold">
        Instructor tools
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => void sendOp({ t: "mode", mode: room.state.mode === "practice" ? "shared" : "practice" })}>
          {room.state.mode === "practice" ? "Back to the shared editor" : "Start practice mode"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => moderate(room.chatMuted ? "unmute_chat" : "mute_chat")}>
          {room.chatMuted ? "Resume chat" : "Pause chat"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => moderate(room.locked ? "unlock" : "lock")}>
          {room.locked ? "Unlock room" : "Lock room"}
        </Button>
      </div>
      {room.state.mode === "practice" && room.practice.copies.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          Spotlight:
          {room.practice.copies.map((copy) => (
            <button key={copy.userId} type="button" className="underline" onClick={() => void sendOp({ t: "spotlight", userId: copy.userId })}>
              {copy.name}
            </button>
          ))}
          <button type="button" className="underline" onClick={() => void sendOp({ t: "spotlight", userId: null })}>
            none
          </button>
        </div>
      ) : null}
      {room.checkpoints.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          Load checkpoint:
          {room.checkpoints.map((checkpoint) => (
            <button key={checkpoint.title} type="button" className="underline" onClick={() => onLoad(checkpoint.code)}>
              {checkpoint.title}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!token || !question.trim()) return;
          void createLabPoll({ sessionId, token, question, options: options.split(",").map((item) => item.trim()).filter(Boolean) }).then(() => {
            setQuestion("");
            setOptions("");
          });
        }}
      >
        <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Quick question for the class" className={inputClassName()} aria-label="Question" />
        <input value={options} onChange={(event) => setOptions(event.target.value)} placeholder="Answers, comma-separated (empty = typed answer)" className={inputClassName()} aria-label="Answers" />
        <div>
          <Button type="submit" variant="secondary">
            Ask
          </Button>
        </div>
      </form>
    </section>
  );
}
