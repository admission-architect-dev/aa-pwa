/** Fake content for tests only. Never load this into a real database. */
export function fakeFormFile() {
  const item = (index: number) => {
    const itemKey = `fake-q${index + 1}`;
    const base = { itemKey, stem: `Fake question ${index + 1}`, explanation: `Fake explanation ${index + 1}`, origin: "ai_reviewed" as const };
    if (index < 5) return { ...base, type: "true_false_not_given" as const, options: ["True", "False", "Not Given"], accepted: ["True"] };
    if (index < 9) return { ...base, type: "single_choice" as const, options: ["A", "B", "C", "D"], accepted: ["B"] };
    return { ...base, type: "gap_fill" as const, options: [] as string[], accepted: ["colour", "color"] };
  };
  return {
    formKey: "ielts-reading-sample" as const,
    title: "Fake reading sample",
    passage: { title: "Fake passage", paragraphs: ["Fake paragraph one.", "Fake paragraph two."] },
    items: Array.from({ length: 13 }, (_, index) => item(index)),
  };
}
