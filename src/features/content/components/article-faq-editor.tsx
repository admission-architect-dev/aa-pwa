"use client";

import { TextField } from "@/components/forms/text-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";

import { MAX_ARTICLE_FAQ } from "../constants/article-links";

export type FaqDraft = { question: string; answer: string };

/**
 * The article's FAQ block in the Studio. The public page shows these items and
 * builds the FAQPage JSON-LD from the same list. Blank rows are dropped on save.
 */
export function ArticleFaqEditor({ items, errors, onChange }: { items: FaqDraft[]; errors: Record<string, string>; onChange: (items: FaqDraft[]) => void }) {
  const update = (index: number, key: keyof FaqDraft, value: string) => onChange(items.map((item, at) => (at === index ? { ...item, [key]: value } : item)));
  return (
    <fieldset className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:p-6">
      <legend className="px-1 font-semibold">Frequently asked questions (optional)</legend>
      <p className="text-sm text-ink-muted">Shown under the article and given to search engines as FAQ data. Answer each question in plain sentences, with no links.</p>
      {errors.faq ? <p className="text-sm font-medium text-danger">{errors.faq}</p> : null}
      {items.length === 0 ? <p className="text-sm text-ink-muted">No questions yet.</p> : null}
      <ol className="flex flex-col gap-5">
        {items.map((item, index) => (
          // Rows have no ids; editors remove and add rather than reorder, so the index is stable.
          <li key={index} className="flex flex-col gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
            <TextField
              name={`faq.${index}.question`}
              label={`Question ${index + 1}`}
              maxLength={200}
              value={item.question}
              onChange={(event) => update(index, "question", event.currentTarget.value)}
              error={errors[`faq.${index}.question`]}
            />
            <TextareaField
              name={`faq.${index}.answer`}
              label={`Answer ${index + 1}`}
              rows={3}
              maxLength={1000}
              value={item.answer}
              onChange={(event) => update(index, "answer", event.currentTarget.value)}
              error={errors[`faq.${index}.answer`]}
            />
            <Button variant="ghost" className="self-start" onClick={() => onChange(items.filter((_, at) => at !== index))}>
              Remove question {index + 1}
            </Button>
          </li>
        ))}
      </ol>
      <Button
        variant="secondary"
        className="self-start"
        disabled={items.length >= MAX_ARTICLE_FAQ}
        onClick={() => onChange([...items, { question: "", answer: "" }])}
      >
        Add a question
      </Button>
    </fieldset>
  );
}
