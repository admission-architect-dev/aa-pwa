import { CLIENT_SERVICE_AGREEMENT, type ClientFormTemplate, GOVERNING_LAW_TBC, REFUND_TERMS_TBC, REGISTERED_BUSINESS_TBC } from "@/features/client-forms/templates";

const FILLED: Record<string, string> = {
  [REGISTERED_BUSINESS_TBC]: "Test Business, 1 Test Street",
  [REFUND_TERMS_TBC]: "test refund terms.",
  [GOVERNING_LAW_TBC]: "test law",
};

/** Test wording only: the current agreement as a later version with every blank filled in (R149). */
export function completedAgreement(version: number): ClientFormTemplate {
  const fill = (text: string) => Object.entries(FILLED).reduce((out, [blank, value]) => out.replaceAll(blank, value), text);
  return {
    ...CLIENT_SERVICE_AGREEMENT,
    version,
    intro: fill(CLIENT_SERVICE_AGREEMENT.intro),
    blocks: CLIENT_SERVICE_AGREEMENT.blocks.map((block) => ({ ...block, paragraphs: block.paragraphs?.map(fill), bullets: block.bullets?.map(fill) })),
    toBeConfirmed: [],
  };
}
