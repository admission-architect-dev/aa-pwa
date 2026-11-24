/** HELP: who a guide is for. */
export const GUIDE_AUDIENCES = {
  student: "Students",
  counsellor: "Counsellors and mentors",
  instructor: "Internship supervisors",
  admin: "Admins",
  parent: "Parents",
} as const;
export type GuideAudience = keyof typeof GUIDE_AUDIENCES;
export const GUIDE_AUDIENCE_KEYS = Object.keys(GUIDE_AUDIENCES) as [GuideAudience, ...GuideAudience[]];

/** Which guides each role sees on its Help page (staff also see their own). */
export const AUDIENCES_FOR_ROLE: Record<string, GuideAudience[]> = {
  student: ["student"],
  parent: ["parent", "student"],
  mentor: ["counsellor", "student"],
  partner: ["instructor"],
  content_editor: ["admin"],
  admin: ["admin", "counsellor", "student", "instructor", "parent"],
  super_admin: ["admin", "counsellor", "student", "instructor", "parent"],
};

/**
 * HELP-03 "?" tips for fields that confuse students. These are the defaults;
 * Content Editors change the text in the studio without a release.
 */
export const DEFAULT_TIPS: Record<string, { label: string; text: string }> = {
  "predicted-grades": { label: "Predicted grades", text: "The grades your school expects you to get in exams you haven't taken yet. Universities use them to make conditional offers. Ask your school for an official letter." },
  cas: { label: "CAS", text: "Confirmation of Acceptance for Studies: a reference number your UK university gives you after you accept an unconditional offer and pay any deposit. You need it for the UK student visa." },
  "financial-affidavit": { label: "Affidavit of financial support", text: "A signed, stamped statement from the person paying for your studies (often a parent) saying they will support you. It's usually sent with their bank statements." },
  "tb-certificate": { label: "TB test certificate", text: "UK visa applicants from Pakistan need a chest X-ray test for tuberculosis at a UK-approved clinic. The certificate is valid for 6 months." },
  "personal-statement": { label: "Personal statement", text: "A short essay about why you want to study the course and what you've done to prepare. UCAS allows 4,000 characters." },
  "english-test": { label: "English test", text: "Most universities ask for IELTS, TOEFL, PTE or Duolingo. Check each course's minimum score; some waive it for O/A level English." },
  "intake": { label: "Intake", text: "When the course starts. Most UK and US courses start in September (autumn); some also start in January or May." },
  "conditional-offer": { label: "Conditional offer", text: "A place you get once you meet the stated conditions, such as final grades or an English score. Send proof as soon as you have it." },
};

/** HELP-03: first-login walkthrough, per role. Short and replayable from Help. */
export const WALKTHROUGHS: Record<string, { title: string; text: string; href: string }[]> = {
  student: [
    { title: "Your dashboard", text: "Next steps, deadlines and sessions are collected here. Start each visit from this page.", href: "/dashboard" },
    { title: "Profile and goals", text: "Add your grades, target countries and budget. The university finder and checklists use them.", href: "/profile" },
    { title: "Documents", text: "Upload transcripts, your passport and more once. Your counsellor reviews them.", href: "/documents" },
    { title: "Applications", text: "Track each university, its deadline and its document checklist in the command center.", href: "/command-center" },
    { title: "Help is always here", text: "Guides, tips and a person to ask are under Help.", href: "/help" },
  ],
  parent: [
    { title: "Your child's progress", text: "See your child's sessions, applications and payments. You can't see their private chats or notes.", href: "/dashboard" },
    { title: "Help", text: "The parent guide explains approvals and payments.", href: "/help" },
  ],
  mentor: [
    { title: "Your dashboard", text: "Your students, new enquiries with their 24-hour timer, today's sessions and documents to review.", href: "/mentor/dashboard" },
    { title: "Availability", text: "Set the times students can book you.", href: "/mentor/availability" },
    { title: "Students", text: "Open a student for their documents, applications, shortlist and career test.", href: "/mentor/students" },
  ],
  partner: [
    { title: "Your organisation", text: "Register and wait for verification. Accept the safeguarding code before working with under-18s.", href: "/partner/dashboard" },
    { title: "Programmes", text: "Create programmes with milestones and tasks, then send them for review.", href: "/partner/programmes" },
    { title: "Submissions", text: "Review interns' work with a score and feedback.", href: "/partner/submissions" },
  ],
  admin: [
    { title: "Today at a glance", text: "Counts link straight to the work waiting: enquiries, refunds, approvals and reviews.", href: "/admin/dashboard" },
    { title: "Users", text: "Search people, suspend accounts with a reason, and see their records.", href: "/admin/users" },
    { title: "Settings", text: "Business rules, budgets and the kill switch (Super Admin).", href: "/admin/settings" },
  ],
};

export function walkthroughFor(role: string): { key: string; steps: (typeof WALKTHROUGHS)[string] } | null {
  const key = role === "super_admin" ? "admin" : role;
  const steps = WALKTHROUGHS[key];
  return steps ? { key, steps } : null;
}
