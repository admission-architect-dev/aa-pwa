"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { TextField } from "@/components/forms/text-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { AUTHORS, GUIDE_STAGES, RELATED_TOOLS } from "../constants/article-links";
import { ARTICLE_TYPE_PATHS, type RevisionKind } from "../constants/article.constants";
import { listArticleRevisions, publishArticle, rollbackArticle, saveArticle, unpublishArticle } from "../server/actions";
import type { StudioArticle, StudioRevision } from "../server/article-admin";
import { ArticleBody } from "./article-body";
import { ArticleFaqEditor, type FaqDraft } from "./article-faq-editor";

const KIND_LABELS: Record<RevisionKind, string> = {
  created: "Created",
  saved: "Saved",
  published: "Published",
  unpublished: "Unpublished",
  rolled_back: "Restored",
};

type SaveInput = Parameters<typeof saveArticle>[0];
type SaveAuthorId = SaveInput["authorId"];

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

type Fields = {
  slug: string;
  title: string;
  summary: string;
  body: string;
  countryTags: string;
  seoTitle: string;
  seoDescription: string;
  reviewDate: string;
  authorId: string;
  reviewedBy: string;
  faq: FaqDraft[];
  relatedTool: string;
  relatedDestination: string;
  stage: string;
  useInAssistant: boolean;
};

/** A destination the Studio can link an article to. */
export type DestinationOption = { slug: string; name: string };

type Choice = { value: string; label: string };

const AUTHOR_CHOICES: Choice[] = Object.values(AUTHORS).map((author) => ({ value: author.id, label: author.nameAndTitle }));
const TOOL_CHOICES: Choice[] = [{ value: "", label: "None" }, ...Object.entries(RELATED_TOOLS).map(([value, tool]) => ({ value, label: tool.label }))];
const STAGE_CHOICES: Choice[] = [{ value: "", label: "None" }, ...Object.entries(GUIDE_STAGES).map(([value, stage]) => ({ value, label: stage.title }))];

function ChoiceField({ name, label, hint, value, choices, error, onChange }: { name: string; label: string; hint?: string; value: string; choices: Choice[]; error?: string; onChange: (value: string) => void }) {
  const id = `field-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <select
        id={id}
        name={name}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="min-h-11 rounded-control border border-field-line bg-surface px-3 text-base text-ink outline-none hover:border-brand focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-1"
      >
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function fieldsFrom({ article }: StudioArticle): Fields {
  const { draft } = article;
  return {
    slug: article.slug,
    title: draft.title,
    summary: draft.summary,
    body: draft.body,
    countryTags: draft.countryTags.join(", "),
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    reviewDate: draft.reviewDate ?? "",
    authorId: draft.authorId,
    reviewedBy: draft.reviewedBy,
    faq: draft.faq.map((item) => ({ ...item })),
    relatedTool: draft.relatedTool,
    relatedDestination: draft.relatedDestination,
    stage: draft.stage,
    useInAssistant: draft.useInAssistant,
  };
}

type Confirming = "publish" | "unpublish" | { revisionId: string; number: number } | null;

const TOOLBAR = [
  { label: "Heading", before: "## ", after: "", sample: "Heading" },
  { label: "Bold", before: "**", after: "**", sample: "bold text" },
  { label: "Italic", before: "_", after: "_", sample: "italic text" },
  { label: "Link", before: "[", after: "](https://)", sample: "link text" },
  { label: "List", before: "- ", after: "", sample: "List item" },
  { label: "Quote", before: "> ", after: "", sample: "Quote" },
] as const;

/** CMS-01: write a draft with a live preview, publish it, and restore earlier revisions. */
export function ArticleEditor({ initial, destinations }: { initial: StudioArticle; destinations: DestinationOption[] }) {
  const router = useRouter();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [fields, setFields] = useState(() => fieldsFrom(initial));
  const [savedFields, setSavedFields] = useState(fields);
  const [revision, setRevision] = useState(initial.article.revision);
  const [isLive, setIsLive] = useState(initial.article.isLive);
  const [slugLocked, setSlugLocked] = useState(initial.article.slugLocked);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [olderRevisions, setOlderRevisions] = useState<StudioRevision[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(fields) !== JSON.stringify(savedFields);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // In-app links and sign-out don't fire beforeunload, so they're asked about here.
    const guardClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      const leavesPage = (link && link.origin === window.location.origin && link.target !== "_blank") || event.target.closest("[data-leave-guard]");
      if (!leavesPage || window.confirm("You have unsaved changes. Leave without saving?")) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guardClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guardClick, true);
    };
  }, [dirty]);

  const choose = (key: "authorId" | "relatedTool" | "relatedDestination" | "stage") => (value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setConfirming(null);
  };
  const destinationChoices: Choice[] = [{ value: "", label: "None" }, ...destinations.map((destination) => ({ value: destination.slug, label: destination.name }))];

  const set = (key: keyof Fields) => (event: { currentTarget: { value: string } }) => {
    const { value } = event.currentTarget;
    setFields((current) => ({ ...current, [key]: value }));
    setConfirming(null);
  };

  function showError(error: { message: string; details: { field?: string; message: string }[] }) {
    const details = error.details.map((detail) => ({ ...detail, code: "", field: detail.field?.startsWith("countryTags.") ? "countryTags" : detail.field }));
    setErrors(fieldErrors({ ...error, code: "VALIDATION_FAILED", requestId: "", details }));
    setNotice({ tone: "error", text: error.message });
    setConfirming(null);
  }

  /**
   * Saves when there are edits. Returns the revision, or null if it failed or if
   * cleaning changed the text, so nobody publishes words they haven't seen.
   */
  async function saveIfNeeded(): Promise<number | null> {
    if (!dirty) return revision;
    setErrors({});
    // Drop blank rows on screen too, so an error's row number matches what the editor sees.
    const filledFaq = fields.faq.filter((item) => item.question.trim() || item.answer.trim());
    if (filledFaq.length !== fields.faq.length) setFields((current) => ({ ...current, faq: filledFaq }));
    const result = await saveArticle({
      articleId: initial.article.id,
      expectedRevision: revision,
      slug: fields.slug,
      title: fields.title,
      summary: fields.summary,
      body: fields.body,
      countryTags: fields.countryTags.split(",").map((tag) => tag.trim()).filter(Boolean),
      seoTitle: fields.seoTitle,
      seoDescription: fields.seoDescription,
      reviewDate: fields.reviewDate,
      authorId: fields.authorId as SaveAuthorId,
      reviewedBy: fields.reviewedBy,
      faq: filledFaq,
      relatedTool: fields.relatedTool as SaveInput["relatedTool"],
      relatedDestination: fields.relatedDestination,
      stage: fields.stage as SaveInput["stage"],
      useInAssistant: fields.useInAssistant,
    });
    if (!result.ok) {
      showError(result.error);
      return null;
    }
    const stored = result.data.fields;
    const cleaned: Fields = { ...stored, countryTags: stored.countryTags.join(", "), reviewDate: stored.reviewDate ?? "", faq: stored.faq.map((item) => ({ ...item })) };
    setRevision(result.data.revision);
    setFields(cleaned);
    setSavedFields(cleaned);
    if (cleaned.body !== fields.body.trim()) {
      setConfirming(null);
      setNotice({ tone: "error", text: "HTML was removed from your article. Check the text below, then save or publish again." });
      return null;
    }
    return result.data.revision;
  }

  function onSave() {
    startTransition(async () => {
      if ((await saveIfNeeded()) === null) return;
      setNotice({ tone: "success", text: isLive ? "Saved. The live page won't change until you publish." : "Draft saved." });
      router.refresh();
    });
  }

  function onPublish() {
    startTransition(async () => {
      const current = await saveIfNeeded();
      if (current === null) return;
      setErrors({});
      const result = await publishArticle({ articleId: initial.article.id, expectedRevision: current });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      setRevision(result.data.revision);
      setIsLive(true);
      setSlugLocked(true);
      setConfirming(null);
      setNotice({ tone: "success", text: "Published. The public page is up to date." });
      router.refresh();
    });
  }

  function onUnpublish() {
    startTransition(async () => {
      const result = await unpublishArticle({ articleId: initial.article.id, expectedRevision: revision });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      setRevision(result.data.revision);
      setIsLive(false);
      setConfirming(null);
      setNotice({ tone: "success", text: "Unpublished. The public page is gone; your draft is kept." });
      router.refresh();
    });
  }

  function onRestore(revisionId: string) {
    startTransition(async () => {
      const result = await rollbackArticle({ articleId: initial.article.id, revisionId, expectedRevision: revision });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      // The restored text comes from the server, so load the page afresh.
      window.location.reload();
    });
  }

  function loadOlder() {
    const shown = [...initial.revisions, ...olderRevisions];
    const before = Math.min(...shown.map((entry) => entry.number));
    startTransition(async () => {
      const result = await listArticleRevisions({ articleId: initial.article.id, before });
      if (!result.ok) {
        showError(result.error);
        return;
      }
      // Keep what's on screen too: a later save moves the newest page forward.
      setOlderRevisions((current) => [...current, ...initial.revisions, ...result.data.revisions]);
      setHasMoreOlder(result.data.hasMore);
    });
  }

  function insert(before: string, after: string, sample: string) {
    const area = bodyRef.current;
    if (!area) return;
    const { selectionStart: start, selectionEnd: end, value } = area;
    const selected = value.slice(start, end) || sample;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    setFields((current) => ({ ...current, body: next }));
    setConfirming(null);
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  const revisions = [...new Map([...initial.revisions, ...olderRevisions].map((entry) => [entry.id, entry])).values()].sort((a, b) => b.number - a.number);
  const canLoadOlder = hasMoreOlder ?? initial.hasMoreRevisions;
  const publicPath = `${ARTICLE_TYPE_PATHS[initial.article.type]}/${fields.slug}`;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={isLive ? "rounded-full bg-brand-soft px-2.5 py-0.5 font-semibold text-brand-strong" : "rounded-full bg-canvas px-2.5 py-0.5 font-semibold text-ink-muted"}>
          {isLive ? "Live" : "Draft"}
        </span>
        {dirty ? <span className="text-ink-muted">Unsaved changes</span> : null}
        {isLive ? <a href={publicPath} target="_blank" rel="noopener noreferrer">View public page</a> : null}
      </div>
      {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}

      <div className="grid gap-5 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 sm:p-6">
        <TextField name="title" label="Title" required maxLength={120} value={fields.title} onChange={set("title")} error={errors.title} />
        <TextField
          name="slug"
          label="Web address"
          hint={slugLocked ? "Locked, so shared links keep working." : publicPath}
          readOnly={slugLocked}
          maxLength={100}
          value={fields.slug}
          onChange={set("slug")}
          error={errors.slug}
        />
        <TextareaField name="summary" label="Summary" rows={2} maxLength={300} value={fields.summary} onChange={set("summary")} error={errors.summary} className="sm:col-span-2" />
      </div>

      <section aria-labelledby="body-heading" className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="body-heading" className="text-lg font-semibold">
            Article
          </h2>
          <Button variant="ghost" className="lg:hidden" onClick={() => setShowPreview((value) => !value)}>
            {showPreview ? "Back to writing" : "Preview"}
          </Button>
        </div>
        <div className="mt-3 grid gap-5 lg:grid-cols-2">
          <div className={showPreview ? "hidden lg:block" : ""}>
            <div role="toolbar" aria-label="Formatting" className="mb-2 flex flex-wrap gap-1">
              {TOOLBAR.map((tool) => (
                <Button key={tool.label} variant="secondary" onClick={() => insert(tool.before, tool.after, tool.sample)}>
                  {tool.label}
                </Button>
              ))}
            </div>
            <label htmlFor="field-body" className="sr-only">
              Article text in Markdown
            </label>
            <textarea
              id="field-body"
              ref={bodyRef}
              name="body"
              rows={22}
              maxLength={100_000}
              value={fields.body}
              onChange={set("body")}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={errors.body ? "field-body-error" : "field-body-hint"}
              className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand"
            />
            {errors.body ? (
              <p id="field-body-error" className="text-sm font-medium text-danger">
                {errors.body}
              </p>
            ) : (
              <p id="field-body-hint" className="text-sm text-ink-muted">
                For a video, put a YouTube link on its own line. HTML and images aren&apos;t allowed.
              </p>
            )}
          </div>
          <div className={showPreview ? "" : "hidden lg:block"}>
            <p className="mb-2 text-sm font-semibold text-ink-muted">Preview</p>
            <div className="min-h-40 overflow-hidden rounded-lg border border-line p-4">
              {fields.body ? <ArticleBody markdown={fields.body} /> : <p className="text-ink-muted">Your article will appear here.</p>}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-5 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 sm:p-6">
        <ChoiceField name="authorId" label="Author" hint="Linked to their profile on the About page." value={fields.authorId} choices={AUTHOR_CHOICES} onChange={choose("authorId")} error={errors.authorId} />
        <TextField name="reviewedBy" label="Reviewed by (optional)" hint="Name of the person who checked this article." maxLength={100} value={fields.reviewedBy} onChange={set("reviewedBy")} error={errors.reviewedBy} />
        <DateField name="reviewDate" label="Review date" hint="When to check this is still accurate." value={fields.reviewDate} onChange={(reviewDate) => set("reviewDate")({ currentTarget: { value: reviewDate } })} error={errors.reviewDate} />
        <TextField name="countryTags" label="Countries" hint="2-letter codes, e.g. GB, CA" value={fields.countryTags} onChange={set("countryTags")} error={errors.countryTags} />
        <TextField name="seoTitle" label="Search title (optional)" maxLength={70} value={fields.seoTitle} onChange={set("seoTitle")} error={errors.seoTitle} />
        <TextareaField name="seoDescription" label="Search description (optional)" rows={2} maxLength={160} value={fields.seoDescription} onChange={set("seoDescription")} error={errors.seoDescription} className="sm:col-span-2" />
        <ChoiceField name="relatedTool" label="Related tool (optional)" hint="Shown as the call-to-action under the article." value={fields.relatedTool} choices={TOOL_CHOICES} onChange={choose("relatedTool")} error={errors.relatedTool} />
        <ChoiceField name="relatedDestination" label="Related destination (optional)" hint="Linked under the article once that destination page is live." value={fields.relatedDestination} choices={destinationChoices} onChange={choose("relatedDestination")} error={errors.relatedDestination} />
        <ChoiceField name="stage" label="Student stage (guides)" hint="Groups the guide on the Guides page." value={fields.stage} choices={STAGE_CHOICES} onChange={choose("stage")} error={errors.stage} />
        <label className="flex items-start gap-3 sm:col-span-2">
          <input
            type="checkbox"
            name="useInAssistant"
            checked={fields.useInAssistant}
            onChange={(event) => {
              const { checked } = event.currentTarget;
              setFields((current) => ({ ...current, useInAssistant: checked }));
              setConfirming(null);
            }}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>
            <span className="font-semibold">Use in AI assistant</span>
            <span className="block text-sm text-ink-muted">I confirm this is accurate. It applies when you publish, and stops after the review date.</span>
          </span>
        </label>
      </div>

      <ArticleFaqEditor
        items={fields.faq}
        errors={errors}
        onChange={(faq) => {
          setFields((current) => ({ ...current, faq }));
          setConfirming(null);
        }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={pending || !dirty} onClick={onSave}>
          {pending ? "Working…" : "Save draft"}
        </Button>
        {confirming === "publish" ? (
          <>
            <Button disabled={pending} onClick={onPublish}>
              Confirm: publish now
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button disabled={pending} onClick={() => setConfirming("publish")}>
            {isLive ? "Publish changes…" : "Publish…"}
          </Button>
        )}
        {isLive ? (
          confirming === "unpublish" ? (
            <>
              <Button variant="secondary" disabled={pending} onClick={onUnpublish}>
                Confirm: take it offline
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="ghost" disabled={pending} onClick={() => setConfirming("unpublish")}>
              Unpublish…
            </Button>
          )
        ) : null}
      </div>

      <section aria-labelledby="history-heading" className="max-w-2xl">
        <h2 id="history-heading" className="mb-2 text-lg font-semibold">
          History
        </h2>
        {dirty ? <p className="mb-2 text-sm text-ink-muted">Save your changes before restoring an earlier version.</p> : null}
        <ol className="divide-y divide-line rounded-card border border-line bg-surface">
          {revisions.map((entry) => {
            const isConfirming = typeof confirming === "object" && confirming?.revisionId === entry.id;
            return (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="min-w-0 text-sm">
                  <span className="font-semibold">
                    {entry.number}. {KIND_LABELS[entry.kind]}
                  </span>{" "}
                  <span className="text-ink-muted">
                    {dateFormat.format(new Date(entry.createdAt))} · {entry.title}
                  </span>
                </span>
                {isConfirming ? (
                  <Button variant="secondary" disabled={pending} onClick={() => onRestore(entry.id)}>
                    Confirm restore to draft
                  </Button>
                ) : (
                  <Button variant="ghost" disabled={pending || dirty || entry.number === revision} onClick={() => setConfirming({ revisionId: entry.id, number: entry.number })}>
                    Restore
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
        {canLoadOlder ? (
          <Button variant="secondary" className="mt-3" disabled={pending} onClick={loadOlder}>
            Load older versions
          </Button>
        ) : null}
      </section>
    </div>
  );
}
