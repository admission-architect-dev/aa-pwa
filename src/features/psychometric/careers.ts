import type { SubjectKey } from "@/features/university-finder/matching";

import type { RiasecType } from "./riasec";

/** PSY-02: what each type means and where it tends to lead. Editable in code; reviewed by counsellors (R84). */
export const TYPES: Record<RiasecType, { name: string; summary: string; careers: string[]; subjects: SubjectKey[] }> = {
  R: {
    name: "Realistic (doer)",
    summary: "You like practical, hands-on work with tools, machines or the outdoors, and seeing a clear result.",
    careers: ["Mechanical or civil engineer", "Electrician or technician", "Pilot", "Architect (technical)", "Agricultural scientist"],
    subjects: ["engineering", "architecture", "science"],
  },
  I: {
    name: "Investigative (thinker)",
    summary: "You enjoy ideas, research and solving problems by analysing them carefully.",
    careers: ["Data scientist", "Doctor or medical researcher", "Software engineer", "Economist", "Laboratory scientist"],
    subjects: ["computer-science", "science", "medicine"],
  },
  A: {
    name: "Artistic (creator)",
    summary: "You like creating, designing and expressing ideas in your own way, with room for originality.",
    careers: ["Graphic or product designer", "Writer or journalist", "Architect (design)", "Film or media producer", "UX designer"],
    subjects: ["arts", "architecture", "social"],
  },
  S: {
    name: "Social (helper)",
    summary: "You enjoy helping, teaching and working closely with people.",
    careers: ["Teacher", "Psychologist or counsellor", "Nurse", "Social worker", "Human resources specialist"],
    subjects: ["social", "medicine", "arts"],
  },
  E: {
    name: "Enterprising (persuader)",
    summary: "You like leading, persuading and taking risks to reach goals.",
    careers: ["Entrepreneur", "Marketing or sales manager", "Lawyer", "Management consultant", "Product manager"],
    subjects: ["business", "law", "social"],
  },
  C: {
    name: "Conventional (organiser)",
    summary: "You like order, detail and clear systems, and doing things accurately.",
    careers: ["Accountant", "Financial analyst", "Auditor", "Operations or project coordinator", "Data administrator"],
    subjects: ["business", "computer-science", "law"],
  },
};

/** Careers and finder subjects for a three-letter code, strongest type first, without repeats. */
export function suggestionsFor(code: string): { careers: string[]; subjects: SubjectKey[] } {
  const letters = code.split("") as RiasecType[];
  const careers: string[] = [];
  const subjects: SubjectKey[] = [];
  letters.forEach((letter, rank) => {
    const type = TYPES[letter];
    if (!type) return;
    careers.push(...type.careers.slice(0, rank === 0 ? 5 : 3).filter((career) => !careers.includes(career)));
    subjects.push(...type.subjects.filter((subject) => !subjects.includes(subject)));
  });
  return { careers, subjects };
}
