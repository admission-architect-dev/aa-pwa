import type { ReactNode } from "react";

import type { ClientFormView, SignatureView } from "../server/client-forms";
import { PAD_HEIGHT, PAD_WIDTH } from "../signature";
import { type ClientFormTemplate, fieldsFor } from "../templates";

const ROLE_LABEL = { student: "Student", guardian: "Parent or guardian", staff: "For The Admission Architect" } as const;

/** Highlights wording the business still has to confirm (R100). */
export function WithPlaceholders({ text, placeholders }: { text: string; placeholders: readonly string[] }) {
  const parts: ReactNode[] = [];
  let rest = text;
  for (;;) {
    const hit = placeholders.map((p) => ({ p, at: rest.indexOf(p) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at)[0];
    if (!hit) break;
    parts.push(rest.slice(0, hit.at), <mark key={parts.length} className="rounded bg-accent-soft px-1 font-semibold text-ink">{hit.p}</mark>);
    rest = rest.slice(hit.at + hit.p.length);
  }
  parts.push(rest);
  return <>{parts}</>;
}

export function SignatureImage({ signature }: { signature: Pick<SignatureView, "method" | "name" | "strokes"> }) {
  if (signature.method === "typed") return <p className="text-3xl italic text-brand-strong">{signature.name}</p>;
  return (
    <svg viewBox={`0 0 ${PAD_WIDTH} ${PAD_HEIGHT}`} className="h-20 w-60 text-brand-strong" role="img" aria-label={`Signature of ${signature.name}`}>
      {signature.strokes.map((stroke, index) => (
        <polyline key={index} points={(stroke.length > 1 ? stroke : [...stroke, [(stroke[0]?.[0] ?? 0) + 1, stroke[0]?.[1] ?? 0]]).map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/** The terms everyone reads before signing: same order as the paper form. */
export function FormTerms({ template }: { template: ClientFormTemplate }) {
  return (
    <div className="flex flex-col gap-6">
      {template.blocks.map((block) => (
        <section key={block.heading} aria-labelledby={`terms-${block.heading}`}>
          <h3 id={`terms-${block.heading}`} className="text-base font-bold text-ink">
            {block.heading}
          </h3>
          {block.paragraphs?.map((paragraph) => (
            <p key={paragraph} className="mt-2 max-w-prose text-ink">
              <WithPlaceholders text={paragraph} placeholders={template.toBeConfirmed} />
            </p>
          ))}
          {block.bullets ? (
            <ul className="mt-2 flex max-w-prose list-disc flex-col gap-1 pl-5 text-ink">
              {block.bullets.map((bullet) => (
                <li key={bullet}>
                  <WithPlaceholders text={bullet} placeholders={template.toBeConfirmed} />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </div>
  );
}

/** A signed (or partly signed) form, read-only. */
export function SignedFormDocument({ template, form }: { template: ClientFormTemplate; form: ClientFormView }) {
  const option = template.choice?.options.find((o) => o.key === form.choice?.key);
  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose text-ink">
        <WithPlaceholders text={template.intro} placeholders={template.toBeConfirmed} />
      </p>
      <section aria-labelledby="form-details">
        <h2 id="form-details" className="text-lg font-bold">
          Details
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {fieldsFor(template, form.minor).map((field) => (
            <div key={field.key}>
              <dt className="text-sm font-semibold text-ink-muted">{field.label}</dt>
              <dd className="text-ink">{form.values[field.key] || "-"}</dd>
            </div>
          ))}
        </dl>
      </section>
      {template.choice && option ? (
        <section aria-labelledby="form-choice">
          <h2 id="form-choice" className="text-lg font-bold">
            {template.choice.heading}
          </h2>
          <p className="mt-2 font-semibold">
            {option.label}: {option.fee}
          </p>
          {option.detailLabel ? (
            <p>
              {option.detailLabel}: {form.choice?.detail}
            </p>
          ) : null}
          <p className="text-ink-muted">How it is paid: {option.payment}</p>
        </section>
      ) : null}
      <FormTerms template={template} />
      <section aria-labelledby="form-consents">
        <h2 id="form-consents" className="text-lg font-bold">
          Consent
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {template.consents.map((consent) => (
            <li key={consent.key} className="flex gap-3">
              <span className="font-semibold">{form.consents[consent.key] ? "Ticked" : "Not ticked"}</span>
              <span className="max-w-prose">{consent.label}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="form-signatures">
        <h2 id="form-signatures" className="text-lg font-bold">
          Signatures
        </h2>
        <ul className="mt-3 flex flex-col gap-5">
          {form.signatures.map((signature) => (
            <li key={signature.role} className="rounded-card border border-line bg-surface p-4">
              <p className="font-semibold">
                {ROLE_LABEL[signature.role]}: {signature.name}
                {signature.title ? `, ${signature.title}` : ""}
              </p>
              <SignatureImage signature={signature} />
              <p className="text-sm text-ink-muted">
                Signed <time dateTime={signature.signedAt}>{new Date(signature.signedAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" })} (Pakistan time)</time>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 break-all text-xs text-ink-muted">Content fingerprint: {form.contentHash}</p>
      </section>
    </div>
  );
}
