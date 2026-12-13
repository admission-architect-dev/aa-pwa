/**
 * A3b: the virtual internships explainer. Only what the platform already does
 * (SRD 4.11 and the internships module): no cohorts, partners or start dates.
 */
export const VIRTUAL_INTERNSHIP_STEPS = [
  { title: "Register your interest", text: "Tell us which subjects interest you. We'll contact you when a programme opens that suits you." },
  { title: "Create your account", text: "If you're under 18, a parent or guardian approves your account first. You also confirm your phone number, so your supervisor can reach you." },
  { title: "Apply to a programme", text: "Each programme runs for a fixed period. The organisation reviews applications and may ask to speak with you before making an offer." },
  { title: "Work on real tasks", text: "You complete tasks online and a supervisor reviews your work, with feedback and a chance to improve it." },
  { title: "Get your certificate", text: "When you finish the programme, you receive a certificate with its own ID that universities can check on our website." },
] as const;

export const VIRTUAL_INTERNSHIP_FAQ = [
  {
    question: "What is a virtual internship?",
    answer: "It is project-based work you do online for an organisation, over a fixed period. You get real tasks, a supervisor reviews your work, and you finish with a certificate.",
  },
  {
    question: "Who are your virtual internships for?",
    answer: "School students in Pakistan in grades 9 to 11 who want to explore a subject before choosing a degree. If you're under 18, a parent or guardian approves your account before you can join.",
  },
  {
    question: "Do I need to travel or miss school?",
    answer: "No. Everything happens online, so you can take part from home.",
  },
  {
    question: "Can universities check my certificate?",
    answer: "Yes. Each certificate has its own ID and a page on our website where a university can confirm it is genuine.",
  },
  {
    question: "When does the next virtual internship start?",
    answer: "We'll tell you when programmes open. Register your interest and we'll contact you.",
  },
  {
    question: "Does a virtual internship guarantee a university place?",
    answer: "No. It gives you real experience to write about in your application, but no one can promise you an offer.",
  },
] as const;
