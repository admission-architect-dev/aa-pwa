import "server-only";

import type { Destination, DestinationFact, DestinationTag, FactKey, Sourced, SourcedText } from "./types";

/**
 * A4 (Dec 2026): twelve more destinations, appended to DESTINATIONS.
 *
 * Only France and Finland are published: their key facts (intakes, tuition, work rights, work after
 * study, visa basics) were all read on official pages on 13 Dec 2026. The other ten are drafts: never
 * shown, linked or listed until every key fact is confirmed and `published` is set to true.
 * Anything not yet confirmed carries NEEDS_VERIFICATION and is listed in the PR. `source` and
 * `checked` are staff only.
 */

/** Not yet confirmed from an official source. A published page may only use it outside its key facts. */
export const NEEDS_VERIFICATION = "needs-verification";
const TBC: Sourced = { source: NEEDS_VERIFICATION, checked: "" };
const CHECKED = "2026-12-13";
/** Facts confirmed for the Europe overview in the destinations-hub change. */
const CHECKED_HUB = "2026-12-06";

const FR_SYSTEM = "https://www.pakistan.campusfrance.org/understand-french-higher-education-system";
const FR_FEES = "https://www.campusfrance.org/en/tuition-fees-France";
const FR_WORK = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2713?lang=en";
const FR_AFTER = "https://www.service-public.gouv.fr/particuliers/vosdroits/F17319?lang=en";
const FR_VISA_PK = "https://www.pakistan.campusfrance.org/apply-to-long-stay-french-student-visa";
const FR_VLS = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2231?lang=en";

const FI_ADMISSIONS = "https://www.studyinfinland.fi/admissions/bachelors-and-masters-admissions";
const FI_FEES = "https://www.studyinfinland.fi/funding-your-studies/fees-and-cost-living";
const FI_AFTER = "https://www.studyinfinland.fi/life-in-finland/opportunities-after-graduation";
const FI_PERMIT = "https://www.studyinfinland.fi/admissions/student-residence-permit";

const DE_FINANCES = "https://www.daad.de/en/studying-in-germany/living-in-germany/finances/";
const DE_WORK = "https://www.make-it-in-germany.com/en/study-vocational-training/studying-in-germany/work";
const DE_STAY = "https://www.make-it-in-germany.com/en/staying-in-germany-after-studies";
const DE_PAKISTAN = "https://pakistan.diplo.de/pk-en/service/2-study-visa-seite-1676104";
const IE_WORK = "https://home-affairs.ec.europa.eu/policies/migration-and-asylum/eu-immigration-portal/student-ireland_en";
const SE_PERMIT = "https://www.migrationsverket.se/en/you-want-to-apply/study/higher-education.html";
const SE_WORK = "https://www.migrationsverket.se/en/news/2026-05-25-new-rules-for-residence-permits-for-studies-in-higher-education.html";
const SE_ADMISSIONS = "https://www.universityadmissions.se/en/";
const SE_ENGLISH = "https://www.universityadmissions.se/en/entry-requirements/english-language-requirements/";
const HU_PERMIT = "https://oif.gov.hu/tanulmanyi-cel";
const NZ_PSW = "https://www.immigration.govt.nz/new-zealand-visas/visas/visa/post-study-work-visa";
const MY_PASS = "https://www.imi.gov.my/index.php/en/main-services/pass/student-pass/";
const MY_GRADUATE = "https://educationmalaysia.gov.my/notices/graduate-pass";
const AE_VISA = "https://u.ae/en/information-and-services/visa-and-emirates-id/Types-of-visas/residence-visa-for-studying-in-the-uae";
const TR_VISA = "https://www.studyinturkiye.gov.tr/StudyinTurkey/ShowDetail?rID=Egqvn0o1tiU=&&cId=PE4Nr0mMoY4=";
const TR_WORK = "https://www.studyinturkiye.gov.tr/StudyinTurkey/ShowDetail?rID=rlsyTUzKZzY=&&cId=PE4Nr0mMoY4=";

/** Drafts only: a general study photo, never seen by students, until the country has its own. */
const STUDY_PHOTO = { src: "/images/aa-study.jpg", alt: "Two students reading a book in front of a bookshelf" } as const;

const FACT_LABELS: Record<FactKey, string> = {
  bachelorLength: "Bachelor's length",
  masterLength: "Master's length",
  intakes: "Main intakes",
  tuition: "Typical tuition",
  postStudyWork: "Work after study",
};
const FACT_KEYS: FactKey[] = ["bachelorLength", "masterLength", "intakes", "tuition", "postStudyWork"];

const at = (source: string, checked = CHECKED): Sourced => ({ source, checked });
const fact = (key: FactKey, value: string, note: string, sourced: Sourced): DestinationFact => ({ key, label: FACT_LABELS[key], value, note, ...sourced });

const FRANCE: Destination = {
  slug: "france",
  published: true,
  name: "France",
  shortName: "France",
  region: "Europe",
  partOf: "europe",
  labels: { findUniversities: "Find universities in France", talkToExpert: "Talk to a France expert", route: "Your France route, step by step" },
  title: "Study in France",
  intro: "Set fees at public universities, 3-year bachelor's degrees and a year to look for work after a master's, in the heart of Europe.",
  seo: {
    title: "Study in France from Pakistan | The Admission Architect",
    description: "Study in France from Pakistan: public university fees, 3-year bachelor's degrees, work rights, a year to find work after a master's and the visa steps.",
  },
  heroImage: { src: "/images/aa-fr.jpg", alt: "Paris street with a café and the Eiffel Tower", position: "50% 50%" },
  circleImage: { src: "/images/aa-circle-fr.jpg", alt: "Student with a backpack holding a notebook", position: "60% 25%" },
  lifeBand: { eyebrow: "Life in France", line: "Paris, Lyon, Toulouse: student life with culture on every corner.", photo: { src: "/images/aa-band-fr.jpg", position: "50% 50%" } },
  facts: [
    fact("bachelorLength", "3 years", "A licence is 3 years and 180 ECTS credits", at(FR_SYSTEM)),
    fact("masterLength", "2 years", "A master's takes 2 years after a bachelor's degree", at(FR_SYSTEM)),
    fact("intakes", "Sep–Oct · Jan–Mar", "Autumn is the main intake, spring the alternative", at(FR_SYSTEM)),
    fact(
      "tuition",
      "€2,902 to €3,950 a year",
      "At public universities for students from outside the EU in 2026–27: €2,902 for a bachelor's, €3,950 for a master's",
      at(FR_FEES),
    ),
    fact("postStudyWork", "1 year", "After a master's, a job search permit lets you stay for 1 year to find work or start a business", at(FR_AFTER)),
  ],
  workRights: { text: "Up to 964 hours a year", ...at(FR_WORK) },
  englishTest: { text: "Each course sets its own language requirement, so check the course page before you apply.", ...TBC },
  goodToKnow: [
    { title: "Apply through Études en France", text: "Every Pakistani applicant for a long-stay student visa applies through Études en France first.", ...at(FR_VISA_PK) },
    { title: "Money to show", text: "For the visa you show at least €891.80 a month for your living costs.", ...at(FR_VLS) },
    { title: "After you arrive", text: "You validate your long-stay visa online within 3 months of arriving, for a fee of €100.", ...at(FR_VLS) },
    { title: "Back in Pakistan", text: "If you plan to work or study further in Pakistan, ask HEC for an equivalence of your French degree.", ...at(FR_SYSTEM) },
  ],
  fromPakistan: {
    visa: [
      {
        text: "You apply through Études en France, fill in the France-Visas form online, then book an appointment with TLScontact at the French Consulate in Islamabad.",
        ...at(FR_VISA_PK),
      },
      { text: "The long-stay student visa, called the VLS-TS, also works as your residence permit for up to 1 year.", ...at(FR_VLS) },
    ],
    costsPkr: [],
  },
  steps: [
    { title: "Choose your course", text: "Use the university finder to compare courses in France." },
    { title: "Études en France", text: "Apply and complete your file on the Études en France platform." },
    { title: "Visa appointment", text: "Fill in the France-Visas form and book TLScontact in Islamabad." },
    { title: "Arrive and validate", text: "Validate your visa online within 3 months of arriving." },
  ],
  faq: [
    {
      question: "How much is tuition in France?",
      answer: "At public universities, students from outside the EU pay €2,902 a year for a bachelor's and €3,950 a year for a master's in 2026–27.",
      ...at(FR_FEES),
    },
    { question: "Can I work while I study in France?", answer: "Yes. You can work up to 964 hours a year while you study.", ...at(FR_WORK) },
    {
      question: "Can I stay in France after I graduate?",
      answer: "After a master's, a job search permit lets you stay for 1 year to look for work or start a business.",
      ...at(FR_AFTER),
    },
    {
      question: "How do Pakistani students apply for a French student visa?",
      answer: "Through Études en France first, then the France-Visas form online and an appointment with TLScontact at the French Consulate in Islamabad.",
      ...at(FR_VISA_PK),
    },
  ],
  officialLinks: [
    { label: "Campus France Pakistan: long-stay student visa", url: FR_VISA_PK },
    { label: "French public service: student visa and residence permit", url: FR_VLS },
    { label: "Campus France: tuition fees", url: FR_FEES },
    { label: "French public service: staying after your degree", url: FR_AFTER },
  ],
  tags: ["low-tuition", "post-study-work", "short-degree"],
  finderCountry: "FR",
  costCalculator: false,
  dateModified: CHECKED,
};

const FINLAND: Destination = {
  slug: "finland",
  published: true,
  name: "Finland",
  shortName: "Finland",
  region: "Europe",
  partOf: "europe",
  labels: { findUniversities: "Find universities in Finland", talkToExpert: "Talk to a Finland expert", route: "Your Finland route, step by step" },
  title: "Study in Finland",
  intro: "English-taught degrees, part-time work while you study and a two-year permit to look for work after you graduate.",
  seo: {
    title: "Study in Finland from Pakistan | The Admission Architect",
    description: "Study in Finland from Pakistan: tuition for students from outside the EU, the January application round, work while you study and a 2-year post-study permit.",
  },
  heroImage: { src: "/images/aa-fi.jpg", alt: "Helsinki Cathedral and Senate Square", position: "60% 60%" },
  circleImage: { src: "/images/aa-circle-fi.jpg", alt: "Student with a backpack and books", position: "50% 25%" },
  lifeBand: { eyebrow: "Life in Finland", line: "Helsinki, Tampere, Oulu: lakes, forests and long summer days.", photo: { src: "/images/aa-band-fi.jpg", position: "50% 70%" } },
  facts: [
    fact("bachelorLength", "Depends on the course", "Check the course page for how long it takes", TBC),
    fact("masterLength", "Depends on the course", "Check the course page for how long it takes", TBC),
    fact("intakes", "Autumn", "Most English-taught degrees have their main application round in January", at(FI_ADMISSIONS)),
    fact("tuition", "€9,000 to €20,000 a year", "For students from outside the EU, depending on the university and course", at(FI_FEES)),
    fact("postStudyWork", "2 years", "A post-study permit lets you look for work or start a business", at(FI_AFTER)),
  ],
  workRights: { text: "30 hours a week on average in term, full time in holidays", ...at(FI_FEES) },
  englishTest: { text: "Accepted English tests and minimum scores vary by university and course.", ...at(FI_ADMISSIONS) },
  goodToKnow: [
    { title: "Money to show", text: "The Finnish Immigration Service asks you to show at least €800 a month, which is €9,600 a year.", ...at(FI_FEES) },
    { title: "Application fee", text: "Students from outside the EU pay a €100 application fee.", ...at(FI_ADMISSIONS) },
    { title: "Free in Finnish or Swedish", text: "Degrees taught in Finnish or Swedish don't charge tuition.", ...at(FI_FEES) },
    { title: "One place per term", text: "You can accept only one study place per term.", ...at(FI_ADMISSIONS) },
  ],
  fromPakistan: {
    visa: [
      {
        text: "You apply for a student residence permit online through Enter Finland, then visit a Finnish embassy or consulate to confirm your identity.",
        ...at(FI_PERMIT),
      },
    ],
    costsPkr: [],
  },
  steps: [
    { title: "Choose your course", text: "Use the university finder to compare courses in Finland." },
    { title: "Apply in January", text: "Most English-taught degrees open their main round in January." },
    { title: "Show your funds", text: "Prepare proof of at least €800 a month." },
    { title: "Residence permit", text: "Apply online through Enter Finland, then confirm your identity at an embassy." },
  ],
  faq: [
    { question: "How much is tuition in Finland?", answer: "Students from outside the EU usually pay €9,000 to €20,000 a year, depending on the university and course.", ...at(FI_FEES) },
    {
      question: "Can I work while I study in Finland?",
      answer: "Yes. You can work up to 30 hours a week on average during the academic year, and full time in the holidays.",
      ...at(FI_FEES),
    },
    { question: "Can I stay in Finland after I graduate?", answer: "Yes. A two-year post-study permit lets you look for work or start a business.", ...at(FI_AFTER) },
    {
      question: "How do I apply for a Finnish student residence permit?",
      answer: "Online through Enter Finland. You then book an appointment at a Finnish embassy or consulate to confirm your identity.",
      ...at(FI_PERMIT),
    },
  ],
  officialLinks: [
    { label: "Study in Finland: bachelor's and master's admissions", url: FI_ADMISSIONS },
    { label: "Study in Finland: student residence permit", url: FI_PERMIT },
    { label: "Study in Finland: fees and cost of living", url: FI_FEES },
    { label: "Study in Finland: after you graduate", url: FI_AFTER },
  ],
  tags: ["post-study-work"],
  finderCountry: "FI",
  costCalculator: false,
  dateModified: CHECKED,
};

type DraftInput = {
  slug: string;
  name: string;
  shortName: string;
  region: string;
  partOf?: string;
  finderCountry: string;
  tags: DestinationTag[];
  /** Key facts confirmed so far; the rest carry NEEDS_VERIFICATION. */
  facts?: DestinationFact[];
  workRights?: SourcedText;
  visa?: SourcedText[];
  goodToKnow?: Destination["goodToKnow"];
};

/** An unpublished destination: what is confirmed so far, everything else waiting for an official source. */
function draft(input: DraftInput): Destination {
  const confirmed = new Map((input.facts ?? []).map((item) => [item.key, item]));
  return {
    slug: input.slug,
    published: false,
    name: input.name,
    shortName: input.shortName,
    region: input.region,
    ...(input.partOf ? { partOf: input.partOf } : {}),
    labels: {
      findUniversities: `Find universities in ${input.shortName}`,
      talkToExpert: `Talk to a ${input.shortName} expert`,
      route: `Your ${input.shortName} route, step by step`,
    },
    title: `Study in ${input.name}`,
    intro: `Our guide to studying in ${input.name} is being checked against official sources.`,
    seo: { title: `Study in ${input.shortName} from Pakistan | The Admission Architect`, description: `Study in ${input.name} from Pakistan.` },
    heroImage: STUDY_PHOTO,
    lifeBand: { eyebrow: `Life in ${input.shortName}`, line: `Studying in ${input.name}.` },
    facts: FACT_KEYS.map((key) => confirmed.get(key) ?? fact(key, "To be confirmed", "We are checking this against the official source", TBC)),
    workRights: input.workRights ?? { text: "To be confirmed", ...TBC },
    englishTest: { text: "To be confirmed", ...TBC },
    goodToKnow: input.goodToKnow ?? [{ title: "Coming soon", text: "We are checking this guide against official sources.", ...TBC }],
    fromPakistan: { visa: input.visa ?? [{ text: "To be confirmed", ...TBC }], costsPkr: [] },
    steps: [{ title: "Talk to us", text: "Book a free call to plan your application." }],
    faq: [{ question: `Can I study in ${input.name} from Pakistan?`, answer: "Yes. Book a free call and we'll check the latest rules with you.", ...TBC }],
    officialLinks: [],
    tags: input.tags,
    finderCountry: input.finderCountry,
    costCalculator: false,
    dateModified: CHECKED,
  };
}

const DRAFTS: Destination[] = [
  draft({
    slug: "germany",
    name: "Germany",
    shortName: "Germany",
    region: "Europe",
    partOf: "europe",
    finderCountry: "DE",
    tags: ["low-tuition", "post-study-work"],
    facts: [
      fact("tuition", "Often free", "At most public universities. You pay a semester fee of €70 to €430.", at(DE_FINANCES)),
      fact("postStudyWork", "Up to 18 months", "To find a job after graduating", at(DE_STAY, CHECKED_HUB)),
    ],
    workRights: { text: "140 full or 280 half days a year", ...at(DE_WORK, CHECKED_HUB) },
    visa: [
      {
        text: "You apply for a student visa through the Federal Foreign Office's Consular Services Portal. The German missions in Pakistan are the Embassy in Islamabad and the Consulate General in Karachi.",
        ...at(DE_PAKISTAN),
      },
    ],
  }),
  draft({
    slug: "ireland",
    name: "Ireland",
    shortName: "Ireland",
    region: "Europe",
    partOf: "europe",
    finderCountry: "IE",
    tags: ["post-study-work"],
    workRights: { text: "20 hours a week in term, 40 in the holidays", ...at(IE_WORK, CHECKED_HUB) },
  }),
  draft({ slug: "spain", name: "Spain", shortName: "Spain", region: "Europe", partOf: "europe", finderCountry: "ES", tags: ["post-study-work"] }),
  draft({ slug: "italy", name: "Italy", shortName: "Italy", region: "Europe", partOf: "europe", finderCountry: "IT", tags: ["low-tuition"] }),
  draft({
    slug: "hungary",
    name: "Hungary",
    shortName: "Hungary",
    region: "Europe",
    partOf: "europe",
    finderCountry: "HU",
    tags: ["low-tuition"],
    workRights: { text: "Up to 30 hours a week in term", ...at(HU_PERMIT) },
    visa: [{ text: "You apply for a residence permit for studies at the Hungarian mission in your home country, and enter on a national D visa.", ...at(HU_PERMIT) }],
  }),
  draft({
    slug: "sweden",
    name: "Sweden",
    shortName: "Sweden",
    region: "Europe",
    partOf: "europe",
    finderCountry: "SE",
    tags: ["post-study-work"],
    facts: [fact("intakes", "Aug · Jan", "Autumn and spring semesters. Students from outside the EU apply in the first round.", at(SE_ADMISSIONS))],
    workRights: { text: "Up to 15 hours a week in term, no limit in summer", ...at(SE_WORK) },
    visa: [{ text: "You apply for a residence permit for higher education online. The Embassy in Islamabad takes paper applications by appointment.", ...at(SE_PERMIT) }],
    goodToKnow: [
      { title: "Money to show", text: "At least SEK 10,656 a month if you apply in 2026.", ...at(SE_PERMIT) },
      { title: "English", text: "Bachelor's degrees ask for IELTS Academic 6.5 overall with no section below 5.5.", ...at(SE_ENGLISH) },
    ],
  }),
  draft({
    slug: "new-zealand",
    name: "New Zealand",
    shortName: "New Zealand",
    region: "Oceania",
    finderCountry: "NZ",
    tags: ["post-study-work"],
    facts: [fact("postStudyWork", "Up to 3 years", "A Post-Study Work Visa after a bachelor's degree or higher", at(NZ_PSW))],
  }),
  draft({
    slug: "malaysia",
    name: "Malaysia",
    shortName: "Malaysia",
    region: "Asia",
    finderCountry: "MY",
    tags: ["close-to-home"],
    facts: [fact("postStudyWork", "1 year", "A Graduate Pass for students from eligible countries", at(MY_GRADUATE))],
    workRights: { text: "Up to 20 hours a week at approved places, with permission", ...at(MY_PASS) },
    visa: [{ text: "Your university or you apply online for a Student Pass through EMGS while you are outside Malaysia.", ...at(MY_PASS) }],
  }),
  draft({
    slug: "uae",
    name: "the UAE",
    shortName: "UAE",
    region: "Middle East",
    finderCountry: "AE",
    tags: ["close-to-home"],
    visa: [{ text: "A student residence visa is sponsored by your university or by a parent living in the UAE.", ...at(AE_VISA) }],
  }),
  draft({
    slug: "turkey",
    name: "Türkiye",
    shortName: "Türkiye",
    region: "Europe and Asia",
    finderCountry: "TR",
    tags: ["close-to-home"],
    workRights: { text: "Only with a separate work permit", ...at(TR_WORK) },
    visa: [{ text: "You get a student visa from a Turkish embassy or consulate, then a student residence permit after you arrive.", ...at(TR_VISA) }],
  }),
];

/** Added in A4, shown after the original five. */
export const MORE_DESTINATIONS: readonly Destination[] = [FRANCE, FINLAND, ...DRAFTS];
