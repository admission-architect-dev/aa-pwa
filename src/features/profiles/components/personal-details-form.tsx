"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors, formValues } from "@/features/auth/components/field-errors";
import { prepareUpload } from "@/lib/files/prepare-upload";

import { LANGUAGES } from "../constants/profile.constants";
import { removePhoto, updatePersonalDetails } from "../server/actions";

type Props = {
  initial: { name: string; phone: string | null; countryCode: string | null; city: string | null; timeZone: string | null; language: string };
  timeZones: readonly string[];
};

/** PROF-01 personal details. */
export function PersonalDetailsForm({ initial, timeZones }: Props) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    setMessage(null);
    startTransition(async () => {
      const result = await updatePersonalDetails({
        name: values.name ?? "",
        phone: values.phone ?? "",
        countryCode: values.countryCode ?? "",
        city: values.city ?? "",
        timeZone: values.timeZone ?? "",
        language: values.language ?? "en",
      });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      setErrors({});
      setMessage({ tone: "success", text: "Saved." });
      router.refresh();
    });
  }

  const field = (name: string, label: string, props: Record<string, string | number | boolean> = {}) => (
    <label className={LABEL_CLASS}>
      {label}
      <input name={name} className={inputClassName(Boolean(errors[name]))} aria-invalid={errors[name] ? true : undefined} {...props} />
      {errors[name] ? <span className={ERROR_CLASS}>{errors[name]}</span> : null}
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      {field("name", "Full name", { defaultValue: initial.name, autoComplete: "name", required: true, maxLength: 100 })}
      {field("phone", "Phone (with country code)", { defaultValue: initial.phone ?? "", autoComplete: "tel", inputMode: "tel", placeholder: "+923001234567" })}
      {field("countryCode", "Country of residence (2 letters)", { defaultValue: initial.countryCode ?? "", maxLength: 2, autoComplete: "country", placeholder: "PK" })}
      {field("city", "City", { defaultValue: initial.city ?? "", autoComplete: "address-level2", maxLength: 80 })}
      <label className={LABEL_CLASS}>
        Time zone
        <input name="timeZone" list="time-zones" defaultValue={initial.timeZone ?? ""} placeholder="Asia/Karachi" className={inputClassName(Boolean(errors.timeZone))} />
        <datalist id="time-zones">
          {timeZones.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        {errors.timeZone ? <span className={ERROR_CLASS}>{errors.timeZone}</span> : null}
      </label>
      <label className={LABEL_CLASS}>
        Preferred language
        <select name="language" defaultValue={initial.language} className={inputClassName()}>
          {Object.entries(LANGUAGES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save details"}
        </Button>
      </div>
    </form>
  );
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** PROF-01 photo: uploaded as raw bytes; the server checks the type and strips metadata. */
export function PhotoUploader({ hasPhoto }: { hasPhoto: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [pending, startTransition] = useTransition();

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    startTransition(async () => {
      // QA bug #29: a camera photo is shrunk in the browser to fit; the server still checks it.
      const prepared = await prepareUpload(file, MAX_PHOTO_BYTES);
      if (!prepared.ok) {
        setError(prepared.message);
        return;
      }
      const response = await fetch("/api/v1/me/photo", { method: "POST", body: prepared.body, headers: { "Content-Type": prepared.body.type || "application/octet-stream" } });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const text =
          typeof body === "object" && body && "error" in body && typeof body.error === "object" && body.error && "message" in body.error
            ? String(body.error.message)
            : "We couldn't upload that photo.";
        setError(text);
        return;
      }
      setVersion((current) => current + 1);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {hasPhoto ? (
        // A private, per-user image served by our API: next/image would cache it in a shared cache.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/v1/me/photo?v=${version}`} alt="Your profile photo" className="size-20 rounded-full border border-line object-cover" />
      ) : (
        <span aria-hidden="true" className="grid size-20 place-items-center rounded-full bg-canvas text-ink-muted">
          No photo
        </span>
      )}
      <div className="flex flex-col gap-2">
        <label className="font-semibold">
          <span className="sr-only">Choose a profile photo</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onChange} disabled={pending} className="min-h-11 text-sm" />
        </label>
        <p className="text-sm text-ink-muted">JPEG, PNG or WebP, up to 2 MB (we shrink bigger photos for you). We remove location and camera details from the file.</p>
        {hasPhoto ? (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await removePhoto({});
                router.refresh();
              })
            }
          >
            Remove photo
          </Button>
        ) : null}
        {error ? <p className={ERROR_CLASS}>{error}</p> : null}
      </div>
    </div>
  );
}
