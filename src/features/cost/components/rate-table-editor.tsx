"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { UK_COST_STRUCTURE } from "../constants/cost.constants";
import { publishCostDraft, saveCostDraft } from "../server/actions";
import type { CostEditorData } from "../server/cost-admin";

/** COST-01: edit a draft of the rates, then publish it as a new locked version. */
export function RateTableEditor({ initial }: { initial: CostEditorData }) {
  const router = useRouter();
  const [amounts, setAmounts] = useState(initial.amounts);
  const [sourceNote, setSourceNote] = useState(initial.sourceNote);
  const [effectiveDate, setEffectiveDate] = useState(initial.effectiveDate);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  // What this tab is based on: the server refuses a save if either has moved on.
  const [baseVersion, setBaseVersion] = useState(initial.latestVersion);
  const [draftToken, setDraftToken] = useState(initial.draftUpdatedAt);
  const nextVersion = (baseVersion ?? 0) + 1;

  async function save() {
    setErrors({});
    const result = await saveCostDraft({ sourceNote, effectiveDate, amounts, baseVersion, baseDraftUpdatedAt: draftToken });
    if (result.ok) {
      setDraftToken(result.data.draftUpdatedAt);
      return result.data.draftUpdatedAt;
    }
    setErrors(fieldErrors(result.error));
    setNotice({ tone: "error", text: result.error.message });
    setConfirming(false);
    return null;
  }

  function onSave() {
    startTransition(async () => {
      if (await save()) {
        setNotice({ tone: "success", text: "Draft saved. It isn't live until you publish it." });
        router.refresh();
      }
    });
  }

  function onPublish() {
    startTransition(async () => {
      const draftUpdatedAt = await save();
      if (!draftUpdatedAt) return;
      const result = await publishCostDraft({ draftUpdatedAt, baseVersion });
      setConfirming(false);
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setNotice({ tone: "error", text: result.error.message });
        return;
      }
      // The next edit starts a new draft on this version, and needs its own source note.
      setBaseVersion(result.data.version);
      setDraftToken(null);
      setSourceNote("");
      setNotice({ tone: "success", text: `Version ${result.data.version} is published.` });
      router.refresh();
    });
  }

  return (
    <div className="mt-6 flex max-w-4xl flex-col gap-6">
      {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
      {UK_COST_STRUCTURE.questions.map((question) => (
        <fieldset key={question.key} className="rounded-card border border-line bg-surface p-4">
          <legend className="px-1 font-semibold">{question.label}</legend>
          <div className="flex flex-col divide-y divide-line">
            {question.options.map((option) => (
              <div key={option.key} className="grid gap-3 py-3 sm:grid-cols-[1fr_9rem_9rem] sm:items-start">
                <p className="text-sm font-medium sm:pt-8">{option.label}</p>
                {UK_COST_STRUCTURE.cityTiers.map((tier) => {
                  const key = `${question.key}:${option.key}:${tier.key}`;
                  return (
                    <TextField
                      key={key}
                      name={key}
                      label={`${tier.label} (£)`}
                      aria-label={`${option.label}, ${tier.label}, pounds per month`}
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={9}
                      value={amounts[key] ?? ""}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setAmounts((current) => ({ ...current, [key]: value }));
                        setConfirming(false);
                      }}
                      error={errors[`amounts.${key}`]}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="grid gap-5 rounded-card border border-line bg-surface p-4 sm:grid-cols-[1fr_12rem]">
        <TextareaField
          name="sourceNote"
          label="Where do these rates come from?"
          rows={2}
          maxLength={500}
          value={sourceNote}
          onChange={(event) => setSourceNote(event.currentTarget.value)}
          error={errors.sourceNote}
        />
        <TextField
          name="effectiveDate"
          label="Goes live on"
          type="date"
          value={effectiveDate}
          onChange={(event) => setEffectiveDate(event.currentTarget.value)}
          error={errors.effectiveDate}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={pending} onClick={onSave}>
          {pending ? "Saving…" : "Save draft"}
        </Button>
        {confirming ? (
          <>
            <Button disabled={pending} onClick={onPublish}>
              Confirm: publish version {nextVersion}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <p className="w-full text-sm text-ink-muted">A published version can&apos;t be edited. To change it later, publish a new one.</p>
          </>
        ) : (
          <Button disabled={pending} onClick={() => setConfirming(true)}>
            Publish…
          </Button>
        )}
      </div>
    </div>
  );
}
