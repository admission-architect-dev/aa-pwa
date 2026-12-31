/**
 * Destination data types. One entry per destination; every count, filter chip, "best for" page and
 * sitemap entry is calculated from these entries, so a new country is one new data entry.
 *
 * `source` and `checked` on every fact are STAFF ONLY: the official page the fact was confirmed on and
 * the date it was checked. They are never rendered to students (tests enforce this).
 */

/** Where a fact was confirmed. Staff and PR reviewers only; never rendered. */
export type Sourced = {
  /** Official government or university page. */
  source: string;
  /** ISO date the fact was last checked on that page. */
  checked: string;
};

export type DestinationTag = "low-tuition" | "post-study-work" | "short-degree" | "close-to-home";

/** `position` is the CSS object-position that keeps the subject in view when the photo is cropped. */
type Photo = { src: string; alt: string; position?: string };

export type FactKey = "bachelorLength" | "masterLength" | "intakes" | "tuition" | "postStudyWork";

export type DestinationFact = Sourced & { key: FactKey; label: string; value: string; note: string };

export type DestinationFaq = Sourced & { question: string; answer: string };

export type SourcedText = Sourced & { text: string };

/** A government or official page students can check for themselves. Public, unlike `source`. */
export type OfficialLink = { label: string; url: string };

export type Destination = {
  /** URL segment: /study-in/<slug>. */
  slug: string;
  /**
   * Only published destinations get a page, a hub row, a sitemap entry and an llms.txt link.
   * Publish a country only once its key facts (intakes, tuition, work rights, post-study work,
   * visa basics) are all confirmed from official sources.
   */
  published: boolean;
  /** "the UK": used in running text. */
  name: string;
  /** "UK": short label for tables and chips. */
  shortName: string;
  region: string;
  /** Set on a country page that belongs to a regional overview, e.g. "europe". */
  partOf?: string;
  /** Button and heading labels (wording, not facts). */
  labels: { findUniversities: string; talkToExpert: string; route: string };
  title: string;
  intro: string;
  /** <title> and meta description. Title at most 60 characters, description 145 to 160. */
  seo: { title: string; description: string };
  heroImage: Photo;
  /** The student in the small circle beside the main photo. Every published destination has its own; drafts use a general one. */
  circleImage?: Photo;
  /** The wide band shows the video if there is one, then `photo` (decorative), then the main photo. */
  lifeBand: { eyebrow: string; line: string; video?: { src: string; poster: string }; photo?: { src: string; position?: string } };
  /** Key facts, in display order. Keys feed the comparison table. */
  facts: readonly DestinationFact[];
  /** Term-time work rights, short form for the comparison table. */
  workRights: SourcedText;
  /** What the visa and universities ask for in English. */
  englishTest: SourcedText;
  goodToKnow: readonly (Sourced & { title: string; text: string })[];
  fromPakistan: {
    /** Where Pakistani students apply for the visa or give biometrics. */
    visa: readonly SourcedText[];
    /**
     * Typical costs as approximate PKR ranges. Only filled once each range is confirmed;
     * an empty list hides the costs part of the section.
     */
    costsPkr: readonly (Sourced & { label: string; range: string })[];
  };
  steps: readonly { title: string; text: string }[];
  faq: readonly DestinationFaq[];
  /**
   * "Official pages to check before you apply": 3 to 5, picked by hand from the government and
   * official pages already used as sources here. Shown to students, so open each one before adding
   * it. No universities, agents or pathway providers. Empty on drafts.
   */
  officialLinks: readonly OfficialLink[];
  tags: readonly DestinationTag[];
  /** University finder country code, or null when the destination spans several countries. */
  finderCountry: string | null;
  /** The cost calculator has data for this country (UK only today). */
  costCalculator: boolean;
  /** ISO date the page content last changed. Feeds JSON-LD and the sitemap. */
  dateModified: string;
};

export type TagDefinition = {
  tag: DestinationTag;
  /** Filter chip label. */
  chip: string;
  h1: string;
  seo: { title: string; description: string };
  intro: string;
  /** Static questions; destination-specific ones are generated from the data. */
  faq: readonly { question: string; answer: string }[];
};
