import type { FaqItem } from "@/lib/seo/json-ld";

/** The home page FAQ. The visible answers and the FAQPage JSON-LD both come from this list. */
export const HOME_FAQ: readonly FaqItem[] = [
  {
    question: "Is the app free to use?",
    answer: "Yes. Creating an account is free, and so are the university finder, Archie (our AI assistant), guides, cost calculator and document vault. Our paid services, Signature Admissions and The Architect Programme, add a dedicated team who handle your applications with you.",
  },
  {
    question: "How much do your services cost?",
    answer: "It depends on your destination and how many applications you need. After your consultation we'll give you a clear price, with no obligation.",
  },
  { question: "Which countries do you cover?", answer: "The UK, USA, Canada, Australia and Europe, with a Global option for other destinations." },
  { question: "I'm under 18. Can I join?", answer: "Yes. A parent or guardian approves your account before you can pay, upload documents or join internships." },
  {
    question: "Who are the mentors?",
    answer: "People with real experience of international admissions. We choose every mentor ourselves, and each one follows our safeguarding rules when working with under-18s.",
  },
  {
    question: "Do you help with visas?",
    answer: "Yes. We guide you through the student visa for your destination: the documents you need, the funds to show and your timeline. The visa decision itself is always made by that country's immigration authority.",
  },
];
