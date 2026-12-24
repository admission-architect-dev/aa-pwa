"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { deleteRecordings, saveSpeakingPrompt, setSpeakingPromptStatus, startSpeaking, submitSpeaking } from "../server/actions";

/** `formId` starts the Speaking half of that beta test. */
export function StartSpeakingButton({ mode, label, formId, disabled = false, describedBy }: { mode: "full" | "part2"; label: string; formId?: string; disabled?: boolean; describedBy?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        disabled={pending || disabled}
        aria-describedby={describedBy}
        onClick={() =>
          startTransition(async () => {
            const result = await startSpeaking(formId ? { mode, formId } : { mode });
            if (!result.ok) return setError(result.error.message);
            router.push(`/speaking/${result.data.attemptId}`);
          })
        }
      >
        {pending ? "Starting…" : label}
      </Button>
      {error ? <span className="max-w-xs text-sm text-danger">{error}</span> : null}
    </span>
  );
}

type Item = { key: string; part: number; prompt: string; points: string[]; maxSeconds: number; recorded: boolean };

/** Records one answer in the browser (SPEAK step 2) and uploads it. Stops itself at the part's time limit. */
function Recorder({ attemptId, item, onDone }: { attemptId: string; item: Item; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "preparing" | "recording" | "uploading" | "done">(item.recorded ? "done" : "idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
  }, []);

  async function begin() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      const media = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48_000 } : undefined);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => chunks.push(event.data);
      media.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (timer.current) clearInterval(timer.current);
        setState("uploading");
        const blob = new Blob(chunks, { type: media.mimeType });
        const response = await fetch(`/api/v1/speaking/answers?attemptId=${attemptId}&item=${item.key}`, { method: "POST", body: blob });
        if (!response.ok) {
          setError("The recording couldn't be saved. Try again.");
          setState("idle");
          return;
        }
        setState("done");
        onDone();
      };
      recorder.current = media;
      media.start();
      setSeconds(0);
      setState("recording");
      timer.current = setInterval(() => {
        setSeconds((value) => {
          if (value + 1 >= item.maxSeconds) media.stop();
          return value + 1;
        });
      }, 1000);
    } catch {
      setError("We couldn't use your microphone. Check your browser's permission.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {state === "recording" ? (
        <>
          <span role="status" className="font-semibold text-danger">Recording… {seconds}s / {item.maxSeconds}s</span>
          <Button variant="secondary" onClick={() => recorder.current?.stop()}>Stop</Button>
        </>
      ) : state === "uploading" ? (
        <span role="status">Saving…</span>
      ) : (
        <Button variant={state === "done" ? "ghost" : "primary"} onClick={() => void begin()}>
          {state === "done" ? "Record again" : "Start recording"}
        </Button>
      )}
      {state === "done" ? <span className="text-sm text-ink-muted">Saved</span> : null}
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </div>
  );
}

/** The whole test: one recorder per question, then submit. */
export function SpeakingRecorder({ attemptId, items }: { attemptId: string; items: Item[] }) {
  const router = useRouter();
  const [recorded, setRecorded] = useState(() => new Set(items.filter((item) => item.recorded).map((item) => item.key)));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="mt-6 flex flex-col gap-6">
      <p className="text-ink-muted">Answer each question out loud. In Part 2, take up to a minute to plan before you start recording.</p>
      <ol className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.key} className="rounded-card border border-line bg-surface p-4">
            <p className="text-sm font-semibold text-ink-muted">Part {item.part} · up to {Math.round(item.maxSeconds / 60) || 1} min</p>
            <p className="mt-1 font-medium">{item.prompt}</p>
            {item.points.length > 0 ? (
              <>
                <p className="mt-2 text-sm">You should say:</p>
                <ul className="list-disc pl-5 text-sm">{item.points.map((point) => <li key={point}>{point}</li>)}</ul>
              </>
            ) : null}
            <div className="mt-3">
              <Recorder attemptId={attemptId} item={item} onDone={() => setRecorded((current) => new Set([...current, item.key]))} />
            </div>
          </li>
        ))}
      </ol>
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <div>
        <Button
          disabled={pending || recorded.size < items.length}
          onClick={() =>
            startTransition(async () => {
              const result = await submitSpeaking({ attemptId });
              if (!result.ok) return setError(result.error.message);
              router.refresh();
            })
          }
        >
          {pending ? "Sending…" : "Get my score"}
        </Button>
      </div>
    </div>
  );
}

/** While the recordings are processed, checks back every few seconds. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

export function DeleteRecordingsButton({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await deleteRecordings({ attemptId });
          router.refresh();
        })
      }
    >
      Delete my recordings now
    </Button>
  );
}

export function SpeakingPromptForm() {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const lines = (key: string) => String(data.get(key) ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
        startTransition(async () => {
          const result = await saveSpeakingPrompt({ part: String(data.get("part")), topic: String(data.get("topic")), questions: lines("questions"), points: lines("points"), origin: String(data.get("origin")) });
          setMessage(result.ok ? { tone: "success", text: "Saved as a draft." } : { tone: "error", text: result.error.details[0]?.message ?? result.error.message });
          if (result.ok) {
            form.reset();
            router.refresh();
          }
        });
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>Part<select name="part" className={inputClassName()}><option value="1">Part 1</option><option value="2">Part 2 (cue card)</option><option value="3">Part 3</option></select></label>
      <label className={LABEL_CLASS}>Topic<input name="topic" required maxLength={120} className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Questions, one per line (Part 2: the task)<textarea name="questions" rows={5} required className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>Part 2 points, one per line<textarea name="points" rows={5} className={`${inputClassName()} py-2`} /></label>
      <label className={LABEL_CLASS}>Where it came from<select name="origin" className={inputClassName()}><option value="in_house">Written in-house</option><option value="licensed">Licensed</option><option value="ai_reviewed">AI-generated, human-reviewed</option></select></label>
      <div className="self-end"><Button type="submit" disabled={pending}>Save prompt</Button></div>
    </form>
  );
}

export function PromptStatusButton({ promptId, status, canPublish }: { promptId: string; status: string; canPublish: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!canPublish || status === "retired") return null;
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await setSpeakingPromptStatus({ promptId, status: status === "live" ? "retired" : "live" });
          router.refresh();
        })
      }
    >
      {status === "live" ? "Retire" : "Publish"}
    </Button>
  );
}
