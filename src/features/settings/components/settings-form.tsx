"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { BILLING_CURRENCIES, SETTINGS, type SettingKey } from "../settings.registry";
import { resetSetting, updateSetting } from "../server/actions";

type Props = {
  settingKey: SettingKey;
  value: unknown;
  isDefault: boolean;
};

/** One business setting: a number, or the list of billing currencies. */
export function SettingForm({ settingKey, value, isDefault }: Props) {
  const router = useRouter();
  const definition = SETTINGS[settingKey];
  const isCurrencyList = settingKey === "payments.currencies";
  const [text, setText] = useState(isCurrencyList ? "" : String(value));
  const [currencies, setCurrencies] = useState<string[]>(Array.isArray(value) ? value.map(String) : []);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const id = `setting-${settingKey.replace(/\W/g, "-")}`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await updateSetting({ key: settingKey, value: isCurrencyList ? currencies : text });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setMessage({ tone: "success", text: "Saved." });
      router.refresh();
    });
  }

  function onReset() {
    setMessage(null);
    startTransition(async () => {
      const result = await resetSetting({ key: settingKey });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      const fallback = SETTINGS[settingKey].default;
      if (Array.isArray(fallback)) setCurrencies([...fallback]);
      else setText(String(fallback));
      setMessage({ tone: "success", text: "Back to the default." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div>
        <label htmlFor={id} className="font-semibold">
          {definition.label}
        </label>
        <p id={`${id}-help`} className="text-sm text-ink-muted">
          {definition.help} {isDefault ? "(default)" : null}
        </p>
      </div>
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      {isCurrencyList ? (
        <fieldset id={id} aria-describedby={`${id}-help`} className="flex flex-wrap gap-4">
          <legend className="sr-only">{definition.label}</legend>
          {BILLING_CURRENCIES.map((currency) => (
            <label key={currency} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={currencies.includes(currency)}
                onChange={(event) =>
                  setCurrencies((current) => (event.target.checked ? [...current, currency] : current.filter((item) => item !== currency)))
                }
              />
              {currency}
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="flex items-center gap-2">
          <input
            id={id}
            inputMode={typeof definition.default === "string" ? "text" : "numeric"}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-describedby={`${id}-help`}
            className="min-h-11 w-32 rounded-lg border border-line-strong bg-surface px-3 text-base"
          />
          {"unit" in definition && definition.unit ? <span className="text-sm text-ink-muted">{definition.unit}</span> : null}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {!isDefault ? (
          <Button type="button" variant="ghost" onClick={onReset} disabled={pending}>
            Use default
          </Button>
        ) : null}
      </div>
    </form>
  );
}
