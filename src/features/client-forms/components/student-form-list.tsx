import Link from "next/link";

import { NOT_READY_MESSAGE } from "../readiness";
import type { StudentFormSummary } from "../server/client-forms";
import { statusLabel } from "./status";

const LINK_CLASS = "mt-1 inline-flex min-h-11 items-center font-bold text-link underline";

/** R100: the student's forms. One that's unfinished shows as not ready instead of a link to sign it (R149). */
export function StudentFormList({ forms }: { forms: StudentFormSummary[] }) {
  return (
    <ul className="mt-6 flex flex-col gap-3">
      {forms.map((item) => (
        <li key={item.templateKey} className="rounded-card border border-line bg-surface p-4">
          <p className="text-sm text-ink-muted">{item.formNumber}</p>
          <p className="text-lg font-semibold">{item.title}</p>
          <p className="text-ink-muted">{item.summary}</p>
          <p className="mt-2 font-medium">{item.form ? statusLabel(item.form) : item.ready ? "Not signed yet" : "Not ready yet"}</p>
          {item.form ? (
            <Link href={`/documents/forms/signed/${item.form.id}`} className={LINK_CLASS}>
              View signed form
            </Link>
          ) : item.ready ? (
            <Link href={`/documents/forms/${item.templateKey}`} className={LINK_CLASS}>
              Fill in and sign
            </Link>
          ) : (
            <p className="mt-1 max-w-prose text-ink-muted">{NOT_READY_MESSAGE}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
