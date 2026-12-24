"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

import { Button } from "@/components/ui/button";

import { EXAM_MENU, examHref, type ExamSlug } from "../exams";

/** Move to another exam's page. It moves on the button, not on the choice, so arrow keys can browse the list. */
export function ExamPicker({ slug }: { slug: ExamSlug }) {
  const router = useRouter();
  const go = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    router.push(examHref(new FormData(event.currentTarget).get("exam") as ExamSlug));
  };
  return (
    <form onSubmit={go} className="grid max-w-[720px] gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <label className="flex flex-col gap-1.5 font-bold">
        Choose a test
        <select key={slug} name="exam" defaultValue={slug} className="min-h-13 w-full rounded-control border-0 bg-surface px-3.5 text-base font-semibold text-ink focus-visible:outline-accent">
          {EXAM_MENU.map((exam) => <option key={exam.slug} value={exam.slug}>{exam.name}: {exam.line}</option>)}
        </select>
      </label>
      <Button type="submit" variant="gold" size="lg">Show this test</Button>
    </form>
  );
}
