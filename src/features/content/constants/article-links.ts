import { FOUNDER } from "./founder";

/**
 * Article authors. Each has a public profile; the Studio picks one by id and
 * the article page links to the profile. Articles saved before authors existed
 * read as the default author.
 */
export const AUTHORS = {
  [FOUNDER.id]: { id: FOUNDER.id, name: FOUNDER.name, jobTitle: FOUNDER.jobTitle, nameAndTitle: FOUNDER.nameAndTitle, profile: FOUNDER.profile, profilePath: FOUNDER.profilePath },
} as const;
export type AuthorId = keyof typeof AUTHORS;
export const AUTHOR_IDS = Object.keys(AUTHORS) as [AuthorId, ...AuthorId[]];
export const DEFAULT_AUTHOR_ID: AuthorId = FOUNDER.id;

export function authorFor(id: string | null | undefined) {
  return AUTHORS[(id ?? "") as AuthorId] ?? AUTHORS[DEFAULT_AUTHOR_ID];
}

/** Free tools an article can point to: one call-to-action under the article. */
export const RELATED_TOOLS = {
  "cost-calculator": { label: "Cost calculator", href: "/cost-calculator", cta: "Estimate your costs", text: "Rent, food, transport and personal spending, worked out for the city centre or suburbs." },
  "ielts-sample": { label: "Free IELTS practice", href: "/ielts-sample", cta: "Try a free IELTS reading test", text: "See where your reading stands with a free practice test." },
  assistant: { label: "Archie, our AI guide", href: "/assistant", cta: "Ask Archie", text: "Ask a follow-up question and get an answer from our guides." },
  "university-finder": { label: "University finder", href: "/university-finder", cta: "Find universities", text: "Search universities that match your subject and budget." },
} as const;
export type RelatedTool = keyof typeof RELATED_TOOLS;
export const RELATED_TOOL_IDS = Object.keys(RELATED_TOOLS) as [RelatedTool, ...RelatedTool[]];

/** A5: student stages that group /guides, each with the tools that help at that stage. */
export const GUIDE_STAGES = {
  "early-planning": {
    title: "Early planning",
    text: "Choosing a country and a course, and getting a first idea of costs.",
    tools: [
      { href: "/study-in", label: "Compare study destinations" },
      { href: "/cost-calculator", label: "Cost calculator" },
      { href: "/assistant", label: "Ask Archie, our AI guide" },
    ],
  },
  "shortlisting-tests": {
    title: "Shortlisting and tests",
    text: "Narrowing down universities and preparing for English and admissions tests.",
    tools: [
      { href: "/university-finder", label: "University finder" },
      { href: "/ielts-sample", label: "Free IELTS reading test" },
    ],
  },
  "applications-funding": {
    title: "Applications and funding",
    text: "Personal statements, applications, scholarships and showing funds for your visa.",
    tools: [
      { href: "/study-abroad-services", label: "Help with applications and visas" },
      { href: "/cost-calculator", label: "Estimate your living costs" },
    ],
  },
} as const;
export type GuideStage = keyof typeof GUIDE_STAGES;
export const GUIDE_STAGE_IDS = Object.keys(GUIDE_STAGES) as [GuideStage, ...GuideStage[]];

/** Most FAQ items an article can have. */
export const MAX_ARTICLE_FAQ = 10;
