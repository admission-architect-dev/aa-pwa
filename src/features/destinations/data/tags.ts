import type { TagDefinition } from "./types";

/**
 * Filter tags and their "best for" pages. A chip and a page exist only while at least
 * MIN_DESTINATIONS_PER_TAG destinations carry the tag (see lib.ts), so a tag can be defined here
 * before enough countries qualify for it.
 */
export const TAG_DEFINITIONS: readonly TagDefinition[] = [
  {
    tag: "low-tuition",
    chip: "Low tuition",
    h1: "Study abroad with low or no tuition fees",
    seo: {
      title: "Low-tuition study abroad | The Admission Architect",
      description:
        "Compare study destinations where public universities charge low or no tuition, with work rights, visa steps and what Pakistani students need to apply.",
    },
    intro:
      "Tuition is often the biggest cost of studying abroad. These destinations have public universities that charge little or no tuition, so your budget goes on living costs and the money you must show for your visa.",
    faq: [
      {
        question: "Does low tuition mean studying abroad is cheap?",
        answer: "Not always. You still pay living costs, and most visas ask you to show money for a year of living costs before you travel.",
      },
    ],
  },
  {
    tag: "post-study-work",
    chip: "Work after study",
    h1: "Study destinations where you can work after graduating",
    seo: {
      title: "Work after study abroad | The Admission Architect",
      description:
        "Compare study destinations that let you stay and work after graduating: how long each work route lasts, who qualifies, and what Pakistani students should know.",
    },
    intro:
      "A work route after graduation lets you earn, build experience and start paying back what your degree cost. Each destination runs its own route with its own length and rules, so compare them before you choose a course.",
    faq: [
      {
        question: "Does a work route mean I will get a job after graduating?",
        answer: "No. A work route lets you stay and look for work or work for a set time. Finding a job is up to you and the employers you apply to.",
      },
    ],
  },
  {
    tag: "short-degree",
    chip: "Shorter degrees",
    h1: "Study destinations with shorter degrees",
    seo: {
      title: "Shorter degrees abroad | The Admission Architect",
      description:
        "Compare study destinations with 3-year bachelor's or 1-year master's degrees, so you spend less time and money on tuition and living costs away from home.",
    },
    intro:
      "A shorter degree means fewer years of tuition and living costs, and an earlier start on your career. These destinations offer 3-year bachelor's degrees or 1-year master's degrees for many courses.",
    faq: [
      {
        question: "Will a shorter degree be accepted back in Pakistan?",
        answer: "If you plan to work or study further in Pakistan, check with HEC how your foreign degree will be treated before you apply.",
      },
    ],
  },
  {
    tag: "close-to-home",
    chip: "Close to home",
    h1: "Study destinations close to Pakistan",
    seo: {
      title: "Study abroad close to Pakistan | The Admission Architect",
      description:
        "Compare study destinations close to Pakistan, with shorter flights and easier trips home, plus tuition, work rights and the visa steps for Pakistani students.",
    },
    intro:
      "Studying closer to home means shorter flights, cheaper trips back and a time zone near your family's. These destinations are a short journey from Pakistan.",
    faq: [
      {
        question: "Why study close to Pakistan?",
        answer: "Shorter, cheaper flights make it easier to visit family during breaks, and a smaller time difference makes it easier to keep in touch.",
      },
    ],
  },
];
