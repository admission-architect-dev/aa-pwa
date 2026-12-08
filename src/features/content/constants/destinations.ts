/**
 * Study-in destination pages. Copy is exactly as written in docs/design/destinations-content.md
 * (approved 2026-12-03): no placeholders and no added figures. Sources and "checked" dates live
 * in docs/design/destinations-sources.md and are staff only: never put them here.
 */

export const DESTINATION_SLUGS = ["uk", "usa", "canada", "australia", "europe"] as const;
export type DestinationSlug = (typeof DESTINATION_SLUGS)[number];

type Photo = { src: string; alt: string };

export type Destination = {
  slug: DestinationSlug;
  /** "the UK": used in running text. */
  name: string;
  /** Button and heading labels (wording, not facts). */
  labels: { findUniversities: string; talkToExpert: string; route: string };
  title: string;
  intro: string;
  heroImage: Photo;
  lifeBand: { eyebrow: string; line: string; video?: { src: string; poster: string } };
  facts: readonly { label: string; value: string; note: string }[];
  goodToKnow?: readonly { title: string; text: string }[];
  steps: readonly { title: string; text: string }[];
  /** The cost calculator has data for this country (UK only today). */
  costCalculator: boolean;
};

/** QA #35: the finder country each destination's "Find universities" button ticks (Europe spans several). */
export const FINDER_COUNTRY: Record<DestinationSlug, string | null> = { uk: "GB", usa: "US", canada: "CA", australia: "AU", europe: null };

/** Shown under the "Good to know" list on every destination page. */
export const RULES_CHANGE_NOTE = "Visa rules and fees change. We check the latest rules with you before you apply.";

export const DESTINATIONS: Record<DestinationSlug, Destination> = {
  uk: {
    slug: "uk",
    name: "the UK",
    labels: { findUniversities: "Find UK universities", talkToExpert: "Talk to a UK expert", route: "Your UK route, step by step" },
    title: "Study in the UK",
    intro: "World-ranked universities, shorter degrees and a clear visa route. Here's what it takes, and how we help you get there.",
    heroImage: { src: "/images/aa-uk.jpg", alt: "Big Ben and the Houses of Parliament, London" },
    lifeBand: {
      eyebrow: "Life in the UK",
      line: "London, Manchester, Edinburgh: cities built for students.",
      video: { src: "/videos/aa-london-reel.mp4", poster: "/images/aa-london-poster.jpg" },
    },
    facts: [
      { label: "Bachelor's length", value: "3 years", note: "4 in Scotland" },
      { label: "Master's length", value: "1 year", note: "Most taught courses" },
      { label: "Main intakes", value: "Sep · Jan", note: "Some in May" },
      { label: "Typical tuition", value: "£10,000 to £26,000", note: "Per year for most classroom-based bachelor's degrees. Lab-based courses and medicine cost more." },
      { label: "Work after study", value: "18 months", note: "Graduate Route for bachelor's and master's graduates applying from January 2027. 3 years after a PhD." },
    ],
    goodToKnow: [
      { title: "Money to show", text: "On top of your first year's tuition, you show £1,570 a month for living costs in London or £1,203 a month elsewhere, for up to 9 months. The money must be in your account for 28 days in a row." },
      { title: "Visa costs", text: "The Student visa costs £558 from outside the UK. You also pay the Immigration Health Surcharge of £776 a year, which gives you access to the NHS." },
      { title: "Working while you study", text: "At degree level you can usually work up to 20 hours a week in term time and full time in the holidays." },
      { title: "Timing", text: "You can apply for your visa up to 6 months before your course starts. Decisions from outside the UK usually take about 3 weeks." },
    ],
    steps: [
      { title: "Shortlist courses", text: "Use the university finder to compare courses in the UK." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply (direct or UCAS)", text: "Personal statement review with a mentor." },
      { title: "CAS, funds and visa", text: "Cost calculator and visa checklist." },
    ],
    costCalculator: true,
  },
  usa: {
    slug: "usa",
    name: "the USA",
    labels: { findUniversities: "Find US universities", talkToExpert: "Talk to a US expert", route: "Your US route, step by step" },
    title: "Study in the USA",
    intro: "Flexible degrees, huge choice and campuses with everything on site. Here's how the US system works, and how we help you through it.",
    heroImage: { src: "/images/aa-us.jpg", alt: "New York skyline" },
    lifeBand: { eyebrow: "Life in the USA", line: "Big campuses, small college towns and cities that never sleep." },
    facts: [
      { label: "Bachelor's length", value: "4 years", note: "Choose your major as you go" },
      { label: "Master's length", value: "1 to 2 years", note: "Most take 2 years" },
      { label: "Main intakes", value: "Aug · Jan", note: "Fall (August) is the main intake" },
      { label: "Typical tuition", value: "About $45,000", note: "Average per year at private universities. Public universities often cost less." },
      { label: "Work after study", value: "12 months", note: "Optional Practical Training (OPT). Up to 24 more months for STEM degrees." },
    ],
    goodToKnow: [
      { title: "Your I-20", text: "Once you accept an offer, your university sends an I-20 form. It shows the cost of your first year and the money you need to prove you can pay it." },
      { title: "The visa interview", text: "You pay the SEVIS fee and the visa fee, then attend an F-1 visa interview at the US embassy or consulate." },
      { title: "Working while you study", text: "You can work on campus up to 20 hours a week while classes are running, and full time in breaks." },
      { title: "Scholarships", text: "Many US universities give merit scholarships to international students, so the price on the website is often not the price you pay." },
    ],
    steps: [
      { title: "Shortlist universities", text: "Use the university finder to compare courses in the USA." },
      { title: "Tests & documents", text: "English test practice and your document vault. Some courses also ask for the SAT or GRE." },
      { title: "Apply (Common App or direct)", text: "Essays and personal statement reviewed with a mentor." },
      { title: "I-20 and F-1 visa", text: "Funds checklist and visa interview preparation." },
    ],
    costCalculator: false,
  },
  canada: {
    slug: "canada",
    name: "Canada",
    labels: { findUniversities: "Find universities in Canada", talkToExpert: "Talk to a Canada expert", route: "Your Canada route, step by step" },
    title: "Study in Canada",
    intro: "Welcoming cities, respected universities and colleges, and a clear path to work after you graduate. Here's what it takes.",
    heroImage: { src: "/images/aa-ca.jpg", alt: "CN Tower, Toronto" },
    lifeBand: { eyebrow: "Life in Canada", line: "Toronto, Vancouver, Montreal: safe, friendly and full of students." },
    facts: [
      { label: "Bachelor's length", value: "4 years", note: "College diplomas take 1 to 3 years" },
      { label: "Master's length", value: "1 to 2 years", note: "Varies by course" },
      { label: "Main intakes", value: "Sep · Jan", note: "Some in May" },
      { label: "Typical tuition", value: "CAD 41,746", note: "Average per year for international bachelor's students. Master's average CAD 24,028." },
      { label: "Work after study", value: "Up to 3 years", note: "Post-graduation work permit, based on your course length" },
    ],
    goodToKnow: [
      { title: "Money to show", text: "On top of your first year's tuition and travel, you show CAD 23,448 for a year of living costs (for applications from 1 September 2026)." },
      { title: "Provincial attestation letter", text: "Most students also need a letter from the province where they'll study. Your college or university helps you get it after you accept your offer." },
      { title: "Working while you study", text: "You can work off campus up to 24 hours a week during classes and full time in scheduled breaks." },
      { title: "After you graduate", text: "Any master's degree of at least 8 months can lead to a 3-year work permit. University graduates need an English level of CLB 7 to apply." },
    ],
    steps: [
      { title: "Shortlist programmes", text: "Use the university finder to compare courses in Canada." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply and accept your offer", text: "Statement of purpose reviewed with a mentor." },
      { title: "Study permit", text: "Funds checklist, attestation letter and visa checklist." },
    ],
    costCalculator: false,
  },
  australia: {
    slug: "australia",
    name: "Australia",
    labels: { findUniversities: "Find universities in Australia", talkToExpert: "Talk to an Australia expert", route: "Your Australia route, step by step" },
    title: "Study in Australia",
    intro: "Top universities, a great lifestyle and generous work rights during and after study. Here's how to get there.",
    heroImage: { src: "/images/aa-au.jpg", alt: "Sydney Harbour Bridge" },
    lifeBand: { eyebrow: "Life in Australia", line: "Sydney, Melbourne, Brisbane: sunshine, beaches and world-class campuses." },
    facts: [
      { label: "Bachelor's length", value: "3 years", note: "An honours year adds 1" },
      { label: "Master's length", value: "1.5 to 2 years", note: "Varies by course" },
      { label: "Main intakes", value: "Feb · Jul", note: "Some in November" },
      { label: "Typical tuition", value: "AUD 36,000 to 50,000", note: "Per year for most bachelor's degrees. Varies by course and university." },
      { label: "Work after study", value: "2 to 3 years", note: "Temporary Graduate visa, based on your degree. You must be 35 or under." },
    ],
    goodToKnow: [
      { title: "Visa cost", text: "The Student visa (subclass 500) costs AUD 2,500." },
      { title: "Money to show", text: "You show at least AUD 29,710 for a year of living costs, plus your tuition and travel." },
      { title: "Working while you study", text: "You can work up to 48 hours a fortnight while your course is running and unlimited hours in breaks." },
      { title: "Health cover", text: "You need Overseas Student Health Cover for your whole stay. Your university can arrange it for you." },
    ],
    steps: [
      { title: "Shortlist courses", text: "Use the university finder to compare courses in Australia." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply and get your CoE", text: "Statement and application reviewed with a mentor. Your university sends a Confirmation of Enrolment once you accept." },
      { title: "Student visa", text: "Funds checklist, health cover and visa checklist." },
    ],
    costCalculator: false,
  },
  europe: {
    slug: "europe",
    name: "Europe",
    labels: { findUniversities: "Find universities in Europe", talkToExpert: "Talk to a Europe expert", route: "Your Europe route, step by step" },
    title: "Study in Europe",
    intro: "Low or no tuition at many public universities, English-taught master's and a whole continent on your doorstep. Germany and Ireland are where most of our students start.",
    heroImage: { src: "/images/aa-eu.jpg", alt: "Brandenburg Gate, Berlin" },
    lifeBand: { eyebrow: "Life in Europe", line: "Berlin, Munich, Dublin: history, culture and easy travel." },
    facts: [
      { label: "Bachelor's length", value: "3 to 4 years", note: "Usually 3 in Germany" },
      { label: "Master's length", value: "1 to 2 years", note: "1 year in Ireland, 2 in Germany" },
      { label: "Main intakes", value: "Sep–Oct · Feb–Apr", note: "Winter and summer semesters" },
      { label: "Typical tuition", value: "Often free", note: "At most public universities in Germany. You pay a semester fee of €70 to €430." },
      { label: "Work after study", value: "1 to 2 years", note: "Up to 18 months to find a job in Germany. 1 year in Ireland, or 2 after a master's." },
    ],
    goodToKnow: [
      { title: "Germany: money to show", text: "Most students open a blocked account with €11,904 for the year, which is €992 a month." },
      { title: "Germany: tuition exceptions", text: "Baden-Württemberg charges students from outside the EU €1,500 a semester, and some universities in Bavaria also charge fees." },
      { title: "Working while you study", text: "In Germany you can work 140 full days or 280 half days a year. In Ireland you can work 20 hours a week in term time and 40 in the holidays." },
      { title: "Language", text: "Many master's degrees are taught in English. Most bachelor's degrees in Germany are taught in German." },
    ],
    steps: [
      { title: "Choose your country and course", text: "Use the university finder to compare courses in Europe." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply", text: "Uni-assist or direct applications, with your motivation letter reviewed by a mentor." },
      { title: "Funds and visa", text: "Blocked account or proof of funds, then the national student visa." },
    ],
    costCalculator: false,
  },
};

export function getDestination(slug: string): Destination | null {
  return (DESTINATION_SLUGS as readonly string[]).includes(slug) ? DESTINATIONS[slug as DestinationSlug] : null;
}

export function destinationHref(slug: DestinationSlug): `/study-in/${DestinationSlug}` {
  return `/study-in/${slug}`;
}
