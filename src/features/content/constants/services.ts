/**
 * A3: the public services page (/study-abroad-services). No prices: every service
 * starts with a free consultation. /services is the signed-in portal, so the
 * public page has its own address.
 */
export const SERVICES_PATH = "/study-abroad-services";
export const VIRTUAL_INTERNSHIPS_PATH = "/virtual-internships-for-students";

/** One course page, for example /virtual-internships-for-students/data-science. */
export function internshipHref(slug: string): string {
  return `${VIRTUAL_INTERNSHIPS_PATH}/${slug}`;
}

/** The consultation every service starts with; the enquiry form records where it came from. */
export function consultationHref(source: string): string {
  return `/contact?utm_source=${encodeURIComponent(source)}&utm_medium=website`;
}

export type Service = {
  /** Anchor on the page, and the enquiry form's utm_campaign. */
  id: string;
  name: string;
  /** Two or three plain sentences. */
  text: string;
  /** An optional page that explains the service in more depth. */
  more?: { href: string; label: string };
};

export const SERVICES: readonly Service[] = [
  {
    id: "university-shortlisting",
    name: "University shortlisting",
    text: "We look at your grades, your budget, your subject and your goals, and build a shortlist of universities that fit you. You see why each university is on the list, with a mix of ambitious and safer choices. We don't push you towards any university.",
  },
  {
    id: "personal-statement-sop",
    name: "Personal statement and SOP writing and review",
    text: "We help you plan and write your personal statement or statement of purpose, then review each draft with clear feedback. The writing stays in your own words, so it sounds like you. We check that each version fits the course you're applying for.",
  },
  {
    id: "application-strategy",
    name: "Application strategy and submission support",
    text: "We plan which applications to make, in what order and by which deadlines. We help you prepare each form and the documents it asks for, and check everything with you before you submit.",
  },
  {
    id: "visa-guidance",
    name: "Visa guidance",
    text: "We explain what your student visa asks for, from documents and proof of funds to the interview, using the official rules for your destination. We help you get your file in order before you apply. No one can promise a visa, and we never will.",
  },
  {
    id: "school-mentoring",
    name: "Mentoring for school students (grades 9–11)",
    text: "For students in grades 9 to 11 who want to plan early. A mentor with experience of international admissions helps you choose subjects, build your activities and plan your tests, so you're ready when applications open. If you're under 18, a parent or guardian approves your account.",
  },
  {
    id: "virtual-internships",
    name: "Virtual internships",
    text: "Supervised, project-based internships for students aged 13 to 18, run online by our mentors. Students complete a project in four weeks and receive a certificate.",
    more: { href: VIRTUAL_INTERNSHIPS_PATH, label: "How our virtual internships work" },
  },
];
