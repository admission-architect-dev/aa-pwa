"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { OPTIONAL_CATEGORIES, type OptionalCategory } from "../notification-types";
import { markAllNotificationsRead, markNotificationRead, retryDelivery, updateNotificationPreferences } from "../server/actions";

export function MarkReadButton({ notificationId }: { notificationId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await markNotificationRead({ notificationId });
          router.refresh();
        })
      }
    >
      Mark as read
    </Button>
  );
}

export function MarkAllReadButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await markAllNotificationsRead({});
          router.refresh();
        })
      }
    >
      {pending ? "Marking…" : "Mark all as read"}
    </Button>
  );
}

/** NOTIF-01: optional email categories. Transactional email always goes. */
export function PreferencesForm({ initial }: { initial: Record<OptionalCategory, boolean> }) {
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const keys = Object.keys(OPTIONAL_CATEGORIES) as OptionalCategory[];

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await updateNotificationPreferences({ emailOn: keys.filter((key) => values[key]) });
      setMessage(result.ok ? { tone: "success", text: "Saved." } : { tone: "error", text: result.error.message });
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <fieldset className="flex flex-col gap-3">
        <legend className="font-semibold">Email me about</legend>
        {keys.map((key) => (
          <label key={key} className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={values[key]}
              onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.checked }))}
            />
            <span>
              <span className="block font-medium">{OPTIONAL_CATEGORIES[key].label}</span>
              <span className="block text-sm text-ink-muted">{OPTIONAL_CATEGORIES[key].help}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-ink-muted">Emails about your bookings, payments and account security are always sent.</p>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save choices"}
        </Button>
      </div>
    </form>
  );
}

export function RetryDeliveryButton({ deliveryId }: { deliveryId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await retryDelivery({ deliveryId });
            if (!result.ok) setError(result.error.message);
            router.refresh();
          })
        }
      >
        Try again
      </Button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}
