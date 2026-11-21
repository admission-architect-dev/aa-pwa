import "server-only";

import { op } from "@/lib/db/connect";

import { type MockItemType, SAMPLE_FORM_KEY, SAMPLE_MINUTES } from "../constants/mock.constants";
import { type MockForm, type MockItem, MockFormModel, MockItemModel } from "./mock.model";

/** What a candidate may see. Built field by field so answer data can't leak (MOCK-02). */
export type PublicQuestion = { id: string; number: number; type: MockItemType; stem: string; options: string[] };
export type PublicForm = {
  id: string;
  title: string;
  minutes: number;
  passage: { title: string; paragraphs: string[] };
  questions: PublicQuestion[];
};

/** Items in the form's order. Throws if one is missing, so a broken form is never scored. */
export async function formItems(form: Pick<MockForm, "itemIds">): Promise<MockItem[]> {
  const rows = await MockItemModel.find({ _id: op({ $in: form.itemIds }) }).lean();
  const byId = new Map(rows.map((row) => [row._id, row]));
  return form.itemIds.map((id) => {
    const item = byId.get(id);
    if (!item) throw new Error("Mock form references a missing item");
    return item;
  });
}

async function toPublicForm(form: MockForm): Promise<PublicForm> {
  const items = await formItems(form);
  return {
    id: form._id,
    title: form.title,
    minutes: SAMPLE_MINUTES,
    passage: { title: form.passage.title, paragraphs: [...form.passage.paragraphs] },
    questions: items.map((item, index) => ({ id: item._id, number: index + 1, type: item.type, stem: item.stem, options: [...item.options] })),
  };
}

export async function findLivePublicForm(): Promise<PublicForm | null> {
  const form = await MockFormModel.findOne({ formKey: SAMPLE_FORM_KEY, status: "live" }).lean();
  return form ? toPublicForm(form) : null;
}

/** The exact paper an attempt was started on, even if a newer version is now live (MOCK-01). */
export async function findPublicForm(formId: string): Promise<PublicForm | null> {
  const form = await MockFormModel.findById(formId).lean();
  return form ? toPublicForm(form) : null;
}
