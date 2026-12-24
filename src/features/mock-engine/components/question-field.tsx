"use client";

import type { ClipboardEvent } from "react";

import { inputClassName } from "@/components/forms/field-styles";

import type { CandidateQuestion } from "../server/attempts";

export type AnswerValue = string | string[];

const TFNG = ["TRUE", "FALSE", "NOT GIVEN"];

/** As in the real computer test: no spelling, grammar or typing help from the browser or its add-ons. */
const NO_WRITING_HELP = { autoComplete: "off", autoCorrect: "off", autoCapitalize: "off", "data-gramm": "false", "data-gramm_editor": "false", "data-enable-grammarly": "false", "data-lt-active": "false" };

/** A choice on its own line, big enough to tap on a phone. */
const CHOICE = "flex items-center gap-3 max-lg:min-h-11";

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

type QuestionFieldProps = {
  question: CandidateQuestion;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  /** Turns off browser writing help and dropping text in (uploaded practice tests). */
  examLike?: boolean;
};

/** The answer control for one question, by question type. */
export function QuestionField({ question, value, onChange, onPaste, examLike = false }: QuestionFieldProps) {
  const text = typeof value === "string" ? value : "";
  const list = Array.isArray(value) ? value : [];
  // An essay with a choice of titles is saved as [title, text].
  const essay = question.options.length > 0 ? (list[1] ?? "") : text;
  const name = `q-${question.id}`;
  return question.type === "single_choice" || question.type === "true_false_not_given" ? (
      <div className="flex flex-col gap-2">
        {(question.options.length > 0 ? question.options : TFNG).map((option) => (
          <label key={option} className={CHOICE}>
            <input type="radio" name={name} checked={text === option} onChange={() => onChange(option)} />
            {option}
          </label>
        ))}
      </div>
    ) : question.type === "multiple_choice" ? (
      <div className="flex flex-col gap-2">
        {question.options.map((option) => (
          <label key={option} className={CHOICE}>
            <input
              type="checkbox"
              checked={list.includes(option)}
              onChange={(event) => onChange(event.target.checked ? [...list, option] : list.filter((item) => item !== option))}
            />
            {option}
          </label>
        ))}
      </div>
    ) : question.type === "matching" && question.prompts.length === 1 ? (
      <select value={list[0] ?? ""} onChange={(event) => onChange([event.target.value])} aria-label="Your answer" className={`${inputClassName()} max-w-md`}>
        <option value="">Choose…</option>
        {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    ) : question.type === "blanks" ? (
      <div className="flex flex-col gap-4">
        {question.prompts.map((prompt, row) => (
          <label key={prompt} className="flex flex-col gap-1.5">
            <span className="font-medium">{prompt}</span>
            <select value={list[row] ?? ""} onChange={(event) => onChange(question.prompts.map((_, index) => (index === row ? event.target.value : (list[index] ?? ""))))} className={`${inputClassName()} max-w-md`}>
              <option value="">Choose…</option>
              {question.rowOptions[row]?.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        ))}
      </div>
    ) : question.type === "matching" ? (
      <div className="flex flex-col gap-2">
        {question.prompts.map((prompt, promptIndex) => (
          <label key={prompt} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40">{prompt}</span>
            <select
              value={list[promptIndex] ?? ""}
              onChange={(event) => {
                const next = [...list];
                while (next.length < question.prompts.length) next.push("");
                next[promptIndex] = event.target.value;
                onChange(next);
              }}
              className={`${inputClassName()} w-auto`}
            >
              <option value="">Choose…</option>
              {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        ))}
      </div>
    ) : question.type === "essay" ? (
      <div className="flex flex-col gap-1">
        {question.options.length > 0 && !list[0] ? <p className="mb-2 font-semibold">Choose one of the questions first.</p> : null}
        <textarea
          value={essay}
          disabled={question.options.length > 0 && !list[0]}
          onChange={(event) => onChange(question.options.length > 0 ? [list[0] ?? "", event.target.value] : event.target.value)}
          onPaste={onPaste}
          onDrop={examLike ? (event) => event.preventDefault() : undefined}
          rows={14}
          spellCheck={false}
          {...(examLike ? NO_WRITING_HELP : {})}
          aria-label="Your answer"
          className={`${inputClassName()} py-2 font-normal`}
        />
        <span className="text-sm text-ink-muted">{countWords(essay)} words{question.minWords ? ` (at least ${question.minWords})` : ""}</span>
      </div>
    ) : (
      <input
        value={text}
        onChange={(event) => onChange(event.target.value)}
        inputMode={question.type === "numeric" ? "decimal" : "text"}
        aria-label="Your answer"
        maxLength={200}
        spellCheck={examLike ? false : undefined}
        {...(examLike ? NO_WRITING_HELP : {})}
        className={`${inputClassName()} max-w-md`}
      />
    );
}
