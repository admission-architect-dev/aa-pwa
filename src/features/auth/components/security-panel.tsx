"use client";

import { type FormEvent, useEffect, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { changePassword, listDevices, signOutDevice, signOutEverywhere } from "@/features/auth/server/actions";
import type { DeviceView } from "@/features/auth/server/session-flows";

import { fieldErrors, formValues } from "./field-errors";
import { leaveAfterSignOut } from "./sign-out-button";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: DISPLAY_TIME_ZONE });

/** AUTH-05/06: signed-in devices, sign-out per device or everywhere, and change password. */
export function SecurityPanel() {
  const [devices, setDevices] = useState<DeviceView[] | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function load() {
    startTransition(async () => {
      const result = await listDevices({});
      if (result.ok) setDevices(result.data);
      else setMessage({ tone: "error", text: result.error.message });
    });
  }
  useEffect(load, []);

  function endDevice(device: DeviceView) {
    startTransition(async () => {
      const result = await signOutDevice({ sessionId: device.id });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      if (result.data.wasThisDevice) {
        leaveAfterSignOut();
        return;
      }
      setMessage({ tone: "success", text: `Signed out ${device.label}.` });
      load();
    });
  }

  function endEverywhere() {
    startTransition(async () => {
      const result = await signOutEverywhere({});
      if (result.ok) leaveAfterSignOut();
      else setMessage({ tone: "error", text: result.error.message });
    });
  }

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="devices-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="devices-heading" className="text-lg font-semibold">
            Signed-in devices
          </h2>
          <p className="text-sm text-ink-muted">If you don&apos;t recognise a device, sign it out and change your password.</p>
        </div>
        {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
        {devices === null ? (
          <p className="text-sm text-ink-muted">Loading devices…</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {devices.map((device) => (
              <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">
                    {device.label}
                    {device.current ? <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">This device</span> : null}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {device.country ?? "Country unknown"} · Last active {timeFormat.format(new Date(device.lastActiveAt))}
                  </p>
                </div>
                <Button variant="secondary" disabled={pending} onClick={() => endDevice(device)}>
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div>
          <Button variant="secondary" disabled={pending} onClick={endEverywhere}>
            Sign out of all devices
          </Button>
        </div>
      </section>
      <ChangePasswordForm />
    </div>
  );
}

function ChangePasswordForm() {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    if (values.newPassword !== values.confirmPassword) {
      setErrors({ confirmPassword: "The two passwords don't match." });
      return;
    }
    startTransition(async () => {
      const result = await changePassword({ currentPassword: values.currentPassword ?? "", newPassword: values.newPassword ?? "" });
      if (result.ok) {
        form.reset();
        setErrors({});
        setNotice({ tone: "success", text: "Password changed. Your other devices have been signed out." });
        return;
      }
      setErrors(fieldErrors(result.error));
      setNotice({ tone: "error", text: result.error.message });
    });
  }

  return (
    <section aria-labelledby="password-heading" className="flex max-w-md flex-col gap-4">
      <h2 id="password-heading" className="text-lg font-semibold">
        Change password
      </h2>
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
        <TextField name="currentPassword" label="Current password" type="password" autoComplete="current-password" required error={errors.currentPassword} />
        <TextField
          name="newPassword"
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters."
          required
          minLength={10}
          maxLength={128}
          error={errors.newPassword}
        />
        <TextField name="confirmPassword" label="Repeat the new password" type="password" autoComplete="new-password" required error={errors.confirmPassword} />
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Change password"}
          </Button>
        </div>
      </form>
    </section>
  );
}
