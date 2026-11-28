"use client";

/** UTM values from the current URL, read when the form is sent so the page itself can stay prerendered. */
export function currentUtm(): { source?: string; medium?: string; campaign?: string } | undefined {
  const params = new URLSearchParams(window.location.search);
  const pick = (key: string) => params.get(key)?.trim().slice(0, 100) || undefined;
  const utm = { source: pick("utm_source"), medium: pick("utm_medium"), campaign: pick("utm_campaign") };
  if (!utm.source && !utm.medium && !utm.campaign) return undefined;
  return {
    ...(utm.source ? { source: utm.source } : {}),
    ...(utm.medium ? { medium: utm.medium } : {}),
    ...(utm.campaign ? { campaign: utm.campaign } : {}),
  };
}

/** The required contact consent and the separate, unticked marketing consent (LEAD-04). */
export function ConsentFields({ idPrefix, error }: { idPrefix: string; error?: string }) {
  const errorId = `${idPrefix}-contact-error`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-3 text-sm text-ink">
          {/* Required, said both visibly and natively (QA pass 2): the form is noValidate, so the server still decides. */}
          <input
            type="checkbox"
            name="contactConsent"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>
            Admission Architect may contact me about this request. <span className="font-semibold">Required.</span>
          </span>
        </label>
        {error ? (
          <p id={errorId} className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input type="checkbox" name="marketingConsent" className="mt-0.5 size-5 shrink-0 accent-brand" />
        <span>Send me occasional news and offers. Optional, and you can unsubscribe at any time.</span>
      </label>
    </div>
  );
}
