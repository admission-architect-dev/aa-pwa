"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { LAB_LANGUAGES, MODULE_KINDS } from "../constants";
import { endLabSession, getLabModule, saveLabModule, saveLabSession, setLabRecording, startLabSession } from "../server/actions";

type Alert = { tone: "error" | "success"; text: string } | null;
const iso = (local: string) => (local ? new Date(local).toISOString() : "");

export function ModuleForm({ programmeId }: { programmeId: string }) {
  const router = useRouter();
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    startTransition(async () => {
      const result = await saveLabModule({ programmeId, week: Number(text("week")), order: Number(text("order") || 0), title: text("title"), kind: text("kind") as "lesson", body: text("body"), videoUrl: text("videoUrl") || null, unlockAt: iso(text("unlockAt")) });
      if (!result.ok) return setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      element.reset();
      setAlert({ tone: "success", text: "Module saved." });
      router.refresh();
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? <div className="sm:col-span-2"><FormAlert tone={alert.tone}>{alert.text}</FormAlert></div> : null}
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Title<input name="title" className={inputClassName()} /></label>
      <div className="grid grid-cols-3 gap-2 sm:col-span-2">
        <label className={LABEL_CLASS}>Week<input name="week" inputMode="numeric" defaultValue="1" className={inputClassName()} /></label>
        <label className={LABEL_CLASS}>Order<input name="order" inputMode="numeric" defaultValue="0" className={inputClassName()} /></label>
        <label className={LABEL_CLASS}>Type<select name="kind" defaultValue="lesson" className={inputClassName()}>{MODULE_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
      </div>
      <label className={LABEL_CLASS}>Opens at (your time)<input name="unlockAt" type="datetime-local" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Video link <span className="font-normal text-ink-muted">(optional, https)</span><input name="videoUrl" type="url" className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Content<textarea name="body" rows={6} className={`${inputClassName()} py-2`} /></label>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Add module</Button></div>
    </form>
  );
}

export function SessionForm({ programmeId }: { programmeId: string }) {
  const router = useRouter();
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "");
    startTransition(async () => {
      const result = await saveLabSession({ programmeId, title: text("title").trim(), startAt: iso(text("startAt")), endAt: iso(text("endAt")), language: text("language") as "python", starterCode: text("starterCode"), meetingUrl: text("meetingUrl").trim() || null });
      if (!result.ok) return setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      element.reset();
      setAlert({ tone: "success", text: "Session scheduled." });
      router.refresh();
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? <div className="sm:col-span-2"><FormAlert tone={alert.tone}>{alert.text}</FormAlert></div> : null}
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Title<input name="title" placeholder="Week 2: loops and lists" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Starts<input name="startAt" type="datetime-local" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Ends<input name="endAt" type="datetime-local" className={inputClassName()} /></label>
      <label className={LABEL_CLASS}>Language<select name="language" defaultValue="python" className={inputClassName()}>{LAB_LANGUAGES.map((language) => <option key={language}>{language}</option>)}</select></label>
      <label className={LABEL_CLASS}>Video call link (Zoom, Meet or Jitsi)<input name="meetingUrl" type="url" className={inputClassName()} /></label>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>Starter code<textarea name="starterCode" rows={6} spellCheck={false} className={`${inputClassName()} py-2 font-mono text-sm`} /></label>
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Schedule session</Button></div>
    </form>
  );
}

export function SessionButtons({ sessionId, status }: { sessionId: string; status: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<{ ok: boolean; error?: { message: string } }>) =>
    startTransition(async () => {
      const result = await work();
      if (!result.ok) setMessage(result.error?.message ?? "That didn't work.");
      else router.refresh();
    });
  return (
    <span className="flex flex-wrap items-center gap-2">
      {status === "scheduled" ? <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => startLabSession({ sessionId }))}>Start</Button> : null}
      {status !== "ended" ? <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => endLabSession({ sessionId }))}>End and save</Button> : null}
      {message ? <span className="text-sm text-danger">{message}</span> : null}
    </span>
  );
}

export function RecordingForm({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await setLabRecording({ sessionId, recordingUrl: url.trim() });
        setMessage(result.ok ? "Saved." : result.error.message);
        if (result.ok) router.refresh();
      }}
    >
      <input value={url} onChange={(event) => setUrl(event.target.value)} type="url" placeholder="Recording link (https)" aria-label="Recording link" className={`${inputClassName()} max-w-sm`} />
      <Button type="submit" variant="secondary">Attach recording</Button>
      {message ? <span className="text-sm">{message}</span> : null}
    </form>
  );
}

/** LAB-01: the module body is fetched through the server, which refuses locked modules. */
export function ModuleReader({ moduleId }: { moduleId: string }) {
  const [state, setState] = useState<{ title: string; body: string; videoUrl: string | null } | { error: string } | null>(null);
  const [pending, startTransition] = useTransition();
  if (!state)
    return (
      <Button type="button" variant="ghost" disabled={pending} onClick={() => startTransition(async () => { const result = await getLabModule({ moduleId }); setState(result.ok ? result.data : { error: result.error.message }); })}>
        Open
      </Button>
    );
  if ("error" in state) return <span className="text-sm text-danger">{state.error}</span>;
  return (
    <div className="mt-2 w-full rounded-lg bg-canvas p-3 text-sm">
      {state.videoUrl ? <p><a href={state.videoUrl} target="_blank" rel="noopener noreferrer" className="underline">Watch the video</a></p> : null}
      <p className="whitespace-pre-line">{state.body}</p>
    </div>
  );
}
