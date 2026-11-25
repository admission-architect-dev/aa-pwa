import Link from "next/link";

import type { SessionUser } from "@/lib/auth/session";

import { GUIDE_AUDIENCES, walkthroughFor } from "../help-content";
import { allGuides, allTips, guidesFor, shouldShowWalkthrough, tipText } from "../server/help";
import { GuideUploadForm, TipEditor, TipToggle, Walkthrough } from "./help-client";

/** A "?" tip next to a confusing term, with text from the CMS (HELP-03). */
export async function HelpTip({ tipKey, label }: { tipKey: string; label: string }) {
  const text = await tipText(tipKey);
  return text ? <TipToggle label={label} text={text} /> : null;
}

/** Shown once on a role's home page until finished or skipped. */
export async function FirstVisitTour({ user }: { user: SessionUser }) {
  const walkthrough = walkthroughFor(user.role);
  if (!walkthrough || !(await shouldShowWalkthrough(user))) return null;
  return (
    <div className="mt-6">
      <Walkthrough steps={walkthrough.steps} startOpen />
    </div>
  );
}

const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** HELP-01/03: guides for the role, the tour, and the glossary of tips. */
export async function HelpCentre({ user }: { user: SessionUser }) {
  const [guides, tips] = await Promise.all([guidesFor(user.role), allTips()]);
  const walkthrough = walkthroughFor(user.role);
  return (
    <div className="mt-6 flex flex-col gap-10">
      {walkthrough ? <Walkthrough steps={walkthrough.steps} startOpen={false} /> : null}
      <section aria-labelledby="guides" className="flex flex-col gap-3">
        <h2 id="guides" className="text-lg font-semibold">
          Guides
        </h2>
        {guides.length === 0 ? <p className="text-ink-muted">The step-by-step guides are being written. Until then, ask us below.</p> : null}
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {guides.map((guide) => (
            <li key={guide.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <span className="block font-semibold">{guide.title}</span>
                <span className="block text-sm text-ink-muted">
                  {GUIDE_AUDIENCES[guide.audience]} · version {guide.version} for release {guide.appVersion} · {size(guide.size)}
                </span>
              </span>
              <a href={`/api/v1/help/guides?guideId=${guide.id}`} className="font-semibold text-brand-strong underline">
                Download PDF
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="terms" className="flex flex-col gap-3">
        <h2 id="terms" className="text-lg font-semibold">
          Terms explained
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          {tips.map((tip) => (
            <div key={tip.key} className="rounded-card border border-line bg-surface p-4">
              <dt className="font-semibold">{tip.label}</dt>
              <dd className="mt-1 text-sm">{tip.text}</dd>
            </div>
          ))}
        </dl>
      </section>
      {["student", "parent"].includes(user.role) ? (
        <section aria-labelledby="ask" className="flex flex-col gap-2">
          <h2 id="ask" className="text-lg font-semibold">
            Still stuck?
          </h2>
          <p>
            Ask the{" "}
            <Link href="/ai-assistant" className="font-semibold text-brand-strong underline">
              AI assistant
            </Link>{" "}
            or{" "}
            <Link href="/ai-assistant/tickets/new" className="font-semibold text-brand-strong underline">
              send a question to a counsellor
            </Link>
            .
          </p>
        </section>
      ) : null}
    </div>
  );
}

/** Content Editors: upload guide versions and edit tips. */
export async function HelpManager() {
  const [guides, tips] = await Promise.all([allGuides(), allTips()]);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <section aria-labelledby="upload" className="flex flex-col gap-3">
        <h2 id="upload" className="text-lg font-semibold">
          Upload a guide
        </h2>
        <GuideUploadForm />
        <ul className="text-sm">
          {guides.map((guide) => (
            <li key={guide.id}>
              {guide.title} · {GUIDE_AUDIENCES[guide.audience]}
              {guide.task ? ` · ${guide.task}` : ""} · v{guide.version} ({guide.appVersion}) · {guide.archived ? "archived" : "current"} ·{" "}
              <a href={`/api/v1/help/guides?guideId=${guide.id}`} className="underline">
                download
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="tips" className="flex flex-col gap-3">
        <h2 id="tips" className="text-lg font-semibold">
          Tips
        </h2>
        {tips.map((tip) => (
          <TipEditor key={tip.key} tipKey={tip.key} label={tip.label} text={tip.text} />
        ))}
      </section>
    </div>
  );
}
