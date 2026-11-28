"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { createArticle } from "../server/actions";

function slugFrom(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
}

export function NewArticleForm() {
  const router = useRouter();
  const [type, setType] = useState<ArticleType>("guide");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createArticle({ type, title, slug });
      if (result.ok) {
        router.push(`/studio/${result.data.id}`);
        return;
      }
      showErrors(fieldErrors(result.error), result.error.details.length > 0 ? "Check the highlighted fields." : result.error.message);
    });
  }

  return (
    <form ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="mt-6 flex max-w-xl flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <fieldset>
        <legend className="text-sm font-semibold text-ink">Type</legend>
        <div className="mt-2 flex gap-5">
          {(["guide", "insight"] as const).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm capitalize">
              <input type="radio" name="type" checked={type === option} onChange={() => setType(option)} className="size-5 accent-brand" />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        name="title"
        label="Title"
        required
        maxLength={120}
        value={title}
        onChange={(event) => {
          const { value } = event.currentTarget;
          setTitle(value);
          if (!slugEdited) setSlug(slugFrom(value));
        }}
        error={errors.title}
      />
      <TextField
        name="slug"
        label="Web address"
        hint={`${ARTICLE_TYPE_PATHS[type]}/${slug || "your-article"}. It locks once the article is published.`}
        required
        maxLength={100}
        value={slug}
        onChange={(event) => {
          setSlugEdited(true);
          setSlug(event.currentTarget.value);
        }}
        error={errors.slug}
      />
      <div>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Creating…" : "Create draft"}
        </Button>
      </div>
    </form>
  );
}
