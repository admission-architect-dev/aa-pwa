import "server-only";

import { MORE_DESTINATIONS } from "./more-destinations";
import type { Destination, SourcedText } from "./types";

export { NEEDS_VERIFICATION } from "./more-destinations";

/**
 * Every study destination, in display order. Student-facing copy follows
 * docs/design/destinations-content.md (approved 2026-12-03, brackets removed 2026-12-13).
 *
 * Rules: only facts confirmed on official government or university pages; anything unconfirmed is
 * left out and listed in the PR under "Needs verification". `source` and `checked` are staff only.
 *
 * To add a country: add one entry here. The hub, filters, "best for" pages, sitemap and JSON-LD
 * all pick it up from this list.
 */

const UK_GRADUATE = "https://www.gov.uk/graduate-visa";
const UK_MONEY = "https://www.gov.uk/student-visa/money";
const UK_VISA = "https://www.gov.uk/student-visa";
const UK_APPLY = "https://www.gov.uk/student-visa/apply-online";
const UK_ENGLISH = "https://www.gov.uk/student-visa/knowledge-of-english";
const UK_IHS = "https://www.gov.uk/healthcare-immigration-application/how-much-pay";
const UK_WORK = "https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-student";
const UK_VAC = "https://www.gov.uk/government/news/changes-to-the-visa-application-centre-service-in-mirpur";
const UK_TB = "https://www.gov.uk/government/publications/tuberculosis-test-for-a-uk-visa-clinics-in-pakistan";

const US_OPT = "https://studyinthestates.dhs.gov/students/work/applying-for-practical-training";
const US_WORK = "https://www.ice.gov/sevis/employment";
const US_TUITION = "https://nces.ed.gov/fastfacts/display.asp?id=76";
const US_VISA = "https://travel.state.gov/content/travel/en/us-visas/study/student-visa.html";
const US_PAKISTAN = "https://pk.usembassy.gov/visas/";

const CA_FUNDS =
  "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html";
const CA_PGWP = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/about.html";
const CA_PGWP_ELIGIBILITY =
  "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/eligibility.html";
const CA_WORK = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html";
const CA_TUITION = "https://www150.statcan.gc.ca/n1/daily-quotidien/250910/dq250910d-eng.htm";
const CA_PAL =
  "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/provincial-attestation-letter.html";
const CA_APPLY = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/apply.html";
const CA_BIOMETRICS = "https://www.canada.ca/en/immigration-refugees-citizenship/services/biometrics/where-to-give.html";
const CA_FEES = "https://ircc.canada.ca/english/information/fees/fees.asp";

const AU_485 = "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-graduate-485/post-higher-education-work";
const AU_500 = "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/student-500";
const AU_PAKISTAN = "https://pakistan.embassy.gov.au/islm/Visas_and_Migration.html";
const AU_IMMI_APP = "https://immi.homeaffairs.gov.au/supporting/Pages/australian-immi-app.aspx";
const AU_TUITION = "https://www.rmit.edu.au/study-with-us/international-students/study/cost-of-studying-in-australia";

const DE_REQUIREMENTS = "https://www.make-it-in-germany.com/en/study-vocational-training/studying-in-germany/requirements";
const DE_FINANCES = "https://www.daad.de/en/studying-in-germany/living-in-germany/finances/";
const DE_WORK = "https://www.make-it-in-germany.com/en/study-vocational-training/studying-in-germany/work";
const DE_STAY = "https://www.make-it-in-germany.com/en/staying-in-germany-after-studies";
const DE_PAKISTAN = "https://pakistan.diplo.de/pk-en/service/2-study-visa-seite-1676104";
const IE_WORK = "https://home-affairs.ec.europa.eu/policies/migration-and-asylum/eu-immigration-portal/student-ireland_en";

const HEC_ATTESTATION = "https://www.hec.gov.pk/english/services/students/DAS/Pages/Degree-Attestation.aspx";
const IBCC_ATTESTATION = "https://ibcc.edu.pk/attestation/";

/**
 * Approved, already-live copy whose official source hasn't been recorded yet. Listed in the PR under
 * "Needs verification"; replace with the official URL and date once checked.
 */
export const NEEDS_SOURCE = "needs-source";
const UNSOURCED = { source: NEEDS_SOURCE, checked: "" } as const;

/** First check of the approved facts, and of the facts added in this change. */
/**
 * Living costs a UK Student visa asks for (source UK_MONEY). The only place these figures live:
 * the UK page and /cost-calculator both read them from here.
 */
export const UK_STUDENT_VISA_MONEY = { londonPerMonth: "£1,570", elsewherePerMonth: "£1,203", maxMonths: 9, heldDays: 28 } as const;

const CHECKED = "2026-12-06";
const CHECKED_NEW = "2026-12-13";

/** Pakistani document attestation: the same for every destination. */
export const PAKISTAN_ATTESTATION: readonly SourcedText[] = [
  {
    text: "HEC attests university degrees through its online, paperless Degree Attestation System, so you don't need to visit an HEC office or post your originals.",
    source: HEC_ATTESTATION,
    checked: CHECKED_NEW,
  },
  {
    text: "IBCC attests Matric and Intermediate certificates from Pakistani boards, and foreign school qualifications such as O and A levels once IBCC has made them equivalent.",
    source: IBCC_ATTESTATION,
    checked: CHECKED_NEW,
  },
];

const FIRST_DESTINATIONS: readonly Destination[] = [
  {
    slug: "uk",
    published: true,
    name: "the UK",
    shortName: "UK",
    region: "Europe",
    labels: { findUniversities: "Find UK universities", talkToExpert: "Talk to a UK expert", route: "Your UK route, step by step" },
    title: "Study in the UK",
    intro: "World-ranked universities, shorter degrees and a clear visa route. Here's what it takes, and how we help you get there.",
    seo: {
      title: "Study in the UK from Pakistan | The Admission Architect",
      description:
        "Study in the UK from Pakistan: 1-year master's degrees, tuition fees, the Graduate Route, term-time work rights, Student visa costs and HEC attestation.",
    },
    heroImage: { src: "/images/aa-uk.jpg", alt: "Big Ben and the Houses of Parliament, London" },
    circleImage: { src: "/images/aa-circle-uk.jpg", alt: "Student in a headscarf holding a book outside a university building", position: "88% 30%" },
    lifeBand: {
      eyebrow: "Life in the UK",
      line: "London, Manchester, Edinburgh: cities built for students.",
      video: { src: "/videos/aa-london-reel.mp4", poster: "/images/aa-london-poster.jpg" },
    },
    facts: [
      { key: "bachelorLength", label: "Bachelor's length", value: "3 years", note: "4 in Scotland", ...UNSOURCED },
      { key: "masterLength", label: "Master's length", value: "1 year", note: "Most taught courses", ...UNSOURCED },
      { key: "intakes", label: "Main intakes", value: "Sep · Jan", note: "Some in May", ...UNSOURCED },
      {
        key: "tuition",
        label: "Typical tuition",
        value: "Fees vary by university and course",
        note: "Check the programme page for the exact fee.",
        source: UK_MONEY,
        checked: CHECKED_NEW,
      },
      {
        key: "postStudyWork",
        label: "Work after study",
        value: "18 months",
        note: "Graduate Route for bachelor's and master's graduates applying from January 2027. 3 years after a PhD.",
        source: UK_GRADUATE,
        checked: CHECKED,
      },
    ],
    workRights: { text: "Up to 20 hours a week in term time at degree level", source: UK_WORK, checked: CHECKED_NEW },
    englishTest: {
      text: "Degree-level study needs English at CEFR level B2. Your university can assess this itself, so it may accept a test other than IELTS.",
      source: UK_ENGLISH,
      checked: CHECKED_NEW,
    },
    goodToKnow: [
      {
        title: "Money to show",
        text: `On top of your first year's tuition, you show ${UK_STUDENT_VISA_MONEY.londonPerMonth} a month for living costs in London or ${UK_STUDENT_VISA_MONEY.elsewherePerMonth} a month elsewhere, for up to ${UK_STUDENT_VISA_MONEY.maxMonths} months. The money must be in your account for ${UK_STUDENT_VISA_MONEY.heldDays} days in a row.`,
        source: UK_MONEY,
        checked: CHECKED,
      },
      {
        title: "Visa costs",
        text: "The Student visa costs £558 from outside the UK. You also pay the Immigration Health Surcharge of £776 a year, which gives you access to the NHS.",
        source: UK_IHS,
        checked: CHECKED,
      },
      {
        title: "Working while you study",
        text: "At degree level you can usually work up to 20 hours a week in term time and full time in the holidays.",
        source: UK_WORK,
        checked: CHECKED_NEW,
      },
      {
        title: "Timing",
        text: "You can apply for your visa up to 6 months before your course starts. Decisions from outside the UK usually take about 3 weeks.",
        source: UK_VISA,
        checked: CHECKED,
      },
    ],
    fromPakistan: {
      visa: [
        {
          text: "You apply online. To prove your identity you either use the UK Immigration: ID Check app or give your fingerprints and photo at a visa application centre. You're told which when you apply.",
          source: UK_APPLY,
          checked: CHECKED_NEW,
        },
        {
          text: "Visa application centres in Pakistan are in Islamabad, Lahore and Karachi, plus Mirpur for an extra fee.",
          source: UK_VAC,
          checked: CHECKED_NEW,
        },
        {
          text: "If you've lived in Pakistan for 6 months or more, you need a tuberculosis test from an approved clinic before you apply.",
          source: UK_TB,
          checked: CHECKED_NEW,
        },
      ],
      costsPkr: [],
    },
    steps: [
      { title: "Shortlist courses", text: "Use the university finder to compare courses in the UK." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply direct or through UCAS", text: "Personal statement review with a mentor." },
      { title: "CAS, funds and visa", text: "Cost calculator and visa checklist." },
    ],
    faq: [
      {
        question: "How long is a master's degree in the UK?",
        answer: "Most taught master's courses in the UK take 1 year. A bachelor's degree usually takes 3 years, or 4 in Scotland.",
        ...UNSOURCED,
      },
      {
        question: "Can I work in the UK after I graduate?",
        answer: "Yes. The Graduate Route lets bachelor's and master's graduates who apply from January 2027 stay and work for 18 months, or 3 years after a PhD.",
        source: UK_GRADUATE,
        checked: CHECKED,
      },
      {
        question: "Can I work while I study in the UK?",
        answer: "At degree level you can usually work up to 20 hours a week in term time and full time in the holidays.",
        source: UK_WORK,
        checked: CHECKED_NEW,
      },
      {
        question: "Do Pakistani students need a TB test for a UK Student visa?",
        answer: "Yes, if you've lived in Pakistan for 6 months or more. The test must be done at an approved clinic before you apply.",
        source: UK_TB,
        checked: CHECKED_NEW,
      },
    ],
    officialLinks: [
      { label: "GOV.UK: Student visa", url: UK_VISA },
      { label: "GOV.UK: money you need for a Student visa", url: UK_MONEY },
      { label: "GOV.UK: English for a Student visa", url: UK_ENGLISH },
      { label: "GOV.UK: healthcare surcharge", url: UK_IHS },
      { label: "GOV.UK: Graduate visa", url: UK_GRADUATE },
    ],
    tags: ["post-study-work", "short-degree"],
    finderCountry: "GB",
    costCalculator: true,
    dateModified: CHECKED_NEW,
  },
  {
    slug: "usa",
    published: true,
    name: "the USA",
    shortName: "USA",
    region: "North America",
    labels: { findUniversities: "Find US universities", talkToExpert: "Talk to a US expert", route: "Your US route, step by step" },
    title: "Study in the USA",
    intro: "Flexible degrees, huge choice and campuses with everything on site. Here's how the US system works, and how we help you through it.",
    seo: {
      title: "Study in the USA from Pakistan | The Admission Architect",
      description:
        "Study in the USA from Pakistan: 4-year bachelor's degrees, average tuition, OPT work after graduation, on-campus jobs, the F-1 visa interview and attestation.",
    },
    heroImage: { src: "/images/aa-us.jpg", alt: "New York skyline" },
    circleImage: { src: "/images/aa-circle-us.jpg", alt: "Student with a backpack and a red folder on campus", position: "50% 0%" },
    lifeBand: { eyebrow: "Life in the USA", line: "Big campuses, small college towns and cities that never sleep.", photo: { src: "/images/aa-band-us.jpg", position: "50% 52%" } },
    facts: [
      { key: "bachelorLength", label: "Bachelor's length", value: "4 years", note: "Choose your major as you go", ...UNSOURCED },
      { key: "masterLength", label: "Master's length", value: "1 to 2 years", note: "Most take 2 years", ...UNSOURCED },
      { key: "intakes", label: "Main intakes", value: "Aug · Jan", note: "Fall, in August, is the main intake", ...UNSOURCED },
      {
        key: "tuition",
        label: "Typical tuition",
        value: "About $40,700",
        note: "Average yearly tuition and fees at private nonprofit 4-year universities in 2022–23.",
        source: US_TUITION,
        checked: CHECKED_NEW,
      },
      {
        key: "postStudyWork",
        label: "Work after study",
        value: "12 months",
        note: "Optional Practical Training, or OPT. Up to 24 more months for STEM degrees.",
        source: US_OPT,
        checked: CHECKED,
      },
    ],
    workRights: { text: "On campus, up to 20 hours a week while classes run", source: US_WORK, checked: CHECKED },
    englishTest: {
      text: "Each university sets the English test and score it accepts, and some courses also ask for the SAT or GRE.",
      source: US_VISA,
      checked: CHECKED_NEW,
    },
    goodToKnow: [
      {
        title: "Your I-20",
        text: "Once you accept an offer, your university sends an I-20 form. It shows the cost of your first year and the money you need to prove you can pay it.",
        source: US_VISA,
        checked: CHECKED,
      },
      {
        title: "The visa interview",
        text: "You pay the SEVIS fee and the visa fee, then attend an F-1 visa interview at the US embassy or consulate.",
        source: US_VISA,
        checked: CHECKED,
      },
      {
        title: "Working while you study",
        text: "You can work on campus up to 20 hours a week while classes are running, and full time in breaks.",
        source: US_WORK,
        checked: CHECKED,
      },
      {
        title: "Scholarships",
        text: "Many US universities give merit scholarships to international students, so the price on the website is often not the price you pay.",
        ...UNSOURCED,
      },
    ],
    fromPakistan: {
      visa: [
        {
          text: "You attend your F-1 visa interview at the US Embassy in Islamabad or the US Consulate General in Karachi, the two places in Pakistan that offer visa services.",
          source: US_PAKISTAN,
          checked: CHECKED_NEW,
        },
        {
          text: "The visa application fee is $185. You also pay the SEVIS I-901 fee once your university registers you and issues your I-20.",
          source: US_VISA,
          checked: CHECKED_NEW,
        },
      ],
      costsPkr: [],
    },
    steps: [
      { title: "Shortlist universities", text: "Use the university finder to compare courses in the USA." },
      { title: "Tests & documents", text: "English test practice and your document vault. Some courses also ask for the SAT or GRE." },
      { title: "Apply through the Common App or direct", text: "Essays and personal statement reviewed with a mentor." },
      { title: "I-20 and F-1 visa", text: "Funds checklist and visa interview preparation." },
    ],
    faq: [
      {
        question: "Where do Pakistani students have their US student visa interview?",
        answer: "At the US Embassy in Islamabad or the US Consulate General in Karachi.",
        source: US_PAKISTAN,
        checked: CHECKED_NEW,
      },
      {
        question: "Can I work in the USA after I graduate?",
        answer: "Yes. Optional Practical Training, or OPT, gives 12 months of work, with up to 24 more months for STEM degrees.",
        source: US_OPT,
        checked: CHECKED,
      },
      {
        question: "Can I work while I study in the USA?",
        answer: "You can work on campus up to 20 hours a week while classes are running, and full time in breaks.",
        source: US_WORK,
        checked: CHECKED,
      },
      {
        question: "How much does the US student visa cost?",
        answer: "The visa application fee is $185. You also pay the SEVIS I-901 fee after your university issues your I-20.",
        source: US_VISA,
        checked: CHECKED_NEW,
      },
    ],
    officialLinks: [
      { label: "US Department of State: student visa", url: US_VISA },
      { label: "US Embassy in Pakistan: visas", url: US_PAKISTAN },
      { label: "US Homeland Security: practical training", url: US_OPT },
      { label: "US Immigration and Customs Enforcement: working as a student", url: US_WORK },
    ],
    tags: ["post-study-work"],
    finderCountry: "US",
    costCalculator: false,
    dateModified: CHECKED_NEW,
  },
  {
    slug: "canada",
    published: true,
    name: "Canada",
    shortName: "Canada",
    region: "North America",
    labels: { findUniversities: "Find universities in Canada", talkToExpert: "Talk to a Canada expert", route: "Your Canada route, step by step" },
    title: "Study in Canada",
    intro: "Welcoming cities, respected universities and colleges, and a clear path to work after you graduate. Here's what it takes.",
    seo: {
      title: "Study in Canada from Pakistan | The Admission Architect",
      description:
        "Study in Canada from Pakistan: average tuition, the post-graduation work permit, off-campus work rights, funds to show, biometrics in Pakistan and attestation.",
    },
    heroImage: { src: "/images/aa-ca.jpg", alt: "CN Tower, Toronto" },
    circleImage: { src: "/images/aa-circle-ca.jpg", alt: "Smiling student in glasses with a red folder", position: "45% 25%" },
    lifeBand: { eyebrow: "Life in Canada", line: "Toronto, Vancouver, Montreal: safe, friendly and full of students.", photo: { src: "/images/aa-band-ca.jpg", position: "50% 45%" } },
    facts: [
      { key: "bachelorLength", label: "Bachelor's length", value: "4 years", note: "College diplomas take 1 to 3 years", ...UNSOURCED },
      { key: "masterLength", label: "Master's length", value: "1 to 2 years", note: "Varies by course", ...UNSOURCED },
      { key: "intakes", label: "Main intakes", value: "Sep · Jan", note: "Some in May", ...UNSOURCED },
      {
        key: "tuition",
        label: "Typical tuition",
        value: "CAD 41,746",
        note: "Average per year for international bachelor's students. Master's average CAD 24,028.",
        source: CA_TUITION,
        checked: CHECKED,
      },
      {
        key: "postStudyWork",
        label: "Work after study",
        value: "Up to 3 years",
        note: "Post-graduation work permit, based on your course length",
        source: CA_PGWP,
        checked: CHECKED,
      },
    ],
    workRights: { text: "Off campus, up to 24 hours a week during classes", source: CA_WORK, checked: CHECKED },
    englishTest: {
      text: "Your college or university sets the English score for admission. To get a work permit after graduating, university graduates need English at CLB 7.",
      source: CA_PGWP_ELIGIBILITY,
      checked: CHECKED,
    },
    goodToKnow: [
      {
        title: "Money to show",
        text: "On top of your first year's tuition and travel, you show CAD 23,448 for a year of living costs, for applications from 1 September 2026.",
        source: CA_FUNDS,
        checked: CHECKED,
      },
      {
        title: "Provincial attestation letter",
        text: "Most students also need a letter from the province where they'll study. Your college or university helps you get it after you accept your offer.",
        source: CA_PAL,
        checked: CHECKED,
      },
      {
        title: "Working while you study",
        text: "You can work off campus up to 24 hours a week during classes and full time in scheduled breaks.",
        source: CA_WORK,
        checked: CHECKED,
      },
      {
        title: "After you graduate",
        text: "Any master's degree of at least 8 months can lead to a 3-year work permit. University graduates need an English level of CLB 7 to apply.",
        source: CA_PGWP_ELIGIBILITY,
        checked: CHECKED,
      },
    ],
    fromPakistan: {
      visa: [
        { text: "You apply for your study permit online.", source: CA_APPLY, checked: CHECKED_NEW },
        { text: "The study permit fee is CAD 150, plus CAD 85 for biometrics.", source: CA_FEES, checked: CHECKED_NEW },
        {
          text: "You give your fingerprints and photo at a visa application centre in Islamabad, Karachi or Lahore.",
          source: CA_BIOMETRICS,
          checked: CHECKED_NEW,
        },
      ],
      costsPkr: [],
    },
    steps: [
      { title: "Shortlist programmes", text: "Use the university finder to compare courses in Canada." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply and accept your offer", text: "Statement of purpose reviewed with a mentor." },
      { title: "Study permit", text: "Funds checklist, attestation letter and visa checklist." },
    ],
    faq: [
      {
        question: "Where do Pakistani students give biometrics for a Canadian study permit?",
        answer: "At a visa application centre in Islamabad, Karachi or Lahore. The biometrics fee is CAD 85.",
        source: CA_BIOMETRICS,
        checked: CHECKED_NEW,
      },
      {
        question: "How much does a Canadian study permit cost?",
        answer: "The study permit fee is CAD 150, plus CAD 85 for biometrics.",
        source: CA_FEES,
        checked: CHECKED_NEW,
      },
      {
        question: "How much money do I need to show for a Canadian study permit?",
        answer: "On top of your first year's tuition and travel, you show CAD 23,448 for a year of living costs, for applications from 1 September 2026.",
        source: CA_FUNDS,
        checked: CHECKED,
      },
      {
        question: "Can I work in Canada after I graduate?",
        answer: "Yes. A post-graduation work permit can last up to 3 years, based on your course length. Any master's degree of at least 8 months can lead to a 3-year permit.",
        source: CA_PGWP,
        checked: CHECKED,
      },
      {
        question: "Can I work while I study in Canada?",
        answer: "You can work off campus up to 24 hours a week during classes and full time in scheduled breaks.",
        source: CA_WORK,
        checked: CHECKED,
      },
    ],
    officialLinks: [
      { label: "Government of Canada: apply for a study permit", url: CA_APPLY },
      { label: "Government of Canada: proof of financial support", url: CA_FUNDS },
      { label: "Government of Canada: provincial attestation letter", url: CA_PAL },
      { label: "Government of Canada: post-graduation work permit", url: CA_PGWP },
    ],
    tags: ["post-study-work"],
    finderCountry: "CA",
    costCalculator: false,
    dateModified: CHECKED_NEW,
  },
  {
    slug: "australia",
    published: true,
    name: "Australia",
    shortName: "Australia",
    region: "Oceania",
    labels: { findUniversities: "Find universities in Australia", talkToExpert: "Talk to an Australia expert", route: "Your Australia route, step by step" },
    title: "Study in Australia",
    intro: "Top universities, a great lifestyle and generous work rights during and after study. Here's how to get there.",
    seo: {
      title: "Study in Australia from Pakistan | The Admission Architect",
      description:
        "Study in Australia from Pakistan: 3-year bachelor's degrees, tuition ranges, the Temporary Graduate visa, work rights, Student visa costs and attestation steps.",
    },
    heroImage: { src: "/images/aa-au.jpg", alt: "Sydney Harbour Bridge" },
    circleImage: { src: "/images/aa-circle-au.jpg", alt: "Student in a pink T-shirt with a backpack", position: "55% 15%" },
    lifeBand: { eyebrow: "Life in Australia", line: "Sydney, Melbourne, Brisbane: sunshine, beaches and world-class campuses.", photo: { src: "/images/aa-band-au.jpg", position: "50% 55%" } },
    facts: [
      { key: "bachelorLength", label: "Bachelor's length", value: "3 years", note: "An honours year adds 1", ...UNSOURCED },
      { key: "masterLength", label: "Master's length", value: "1.5 to 2 years", note: "Varies by course", ...UNSOURCED },
      { key: "intakes", label: "Main intakes", value: "Feb · Jul", note: "Some in November", ...UNSOURCED },
      {
        key: "tuition",
        label: "Typical tuition",
        value: "AUD 36,000 to 50,000",
        note: "Per year for most bachelor's degrees. Varies by course and university.",
        source: AU_TUITION,
        checked: CHECKED,
      },
      {
        key: "postStudyWork",
        label: "Work after study",
        value: "2 to 3 years",
        note: "Temporary Graduate visa, based on your degree. You must be 35 or under.",
        source: AU_485,
        checked: CHECKED,
      },
    ],
    workRights: { text: "Up to 48 hours a fortnight while your course runs", source: AU_500, checked: CHECKED },
    englishTest: {
      text: "You give an English test score with your visa application unless you're exempt, and your university sets its own minimum score too.",
      source: AU_500,
      checked: CHECKED_NEW,
    },
    goodToKnow: [
      { title: "Visa cost", text: "The Student visa, subclass 500, costs AUD 2,500.", source: AU_500, checked: CHECKED },
      {
        title: "Money to show",
        text: "You show at least AUD 29,710 for a year of living costs, plus your tuition and travel.",
        source: AU_500,
        checked: CHECKED,
      },
      {
        title: "Working while you study",
        text: "You can work up to 48 hours a fortnight while your course is running and unlimited hours in breaks.",
        source: AU_500,
        checked: CHECKED,
      },
      {
        title: "Health cover",
        text: "You need Overseas Student Health Cover for your whole stay. Your university can arrange it for you.",
        ...UNSOURCED,
      },
    ],
    fromPakistan: {
      visa: [
        { text: "You apply online for the Student visa, subclass 500, from outside Australia.", source: AU_500, checked: CHECKED_NEW },
        {
          text: "You give your biometrics at an Australian Biometrics Collection Centre. No appointment is needed.",
          source: AU_PAKISTAN,
          checked: CHECKED_NEW,
        },
        {
          text: "If your application qualifies, you can use the Australian Immi App instead.",
          source: AU_IMMI_APP,
          checked: CHECKED_NEW,
        },
      ],
      costsPkr: [],
    },
    steps: [
      { title: "Shortlist courses", text: "Use the university finder to compare courses in Australia." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      {
        title: "Apply and get your CoE",
        text: "Statement and application reviewed with a mentor. Your university sends a Confirmation of Enrolment once you accept.",
      },
      { title: "Student visa", text: "Funds checklist, health cover and visa checklist." },
    ],
    faq: [
      {
        question: "How much does an Australian Student visa cost?",
        answer: "The Student visa, subclass 500, costs AUD 2,500.",
        source: AU_500,
        checked: CHECKED,
      },
      {
        question: "Do I need an English test for an Australian Student visa?",
        answer: "Yes, unless you're exempt. You give an English test score with your visa application, and your university sets its own minimum score too.",
        source: AU_500,
        checked: CHECKED_NEW,
      },
      {
        question: "Can I work in Australia after I graduate?",
        answer: "The Temporary Graduate visa usually lets you stay and work for 2 to 3 years, based on your degree. You must be 35 or under.",
        source: AU_485,
        checked: CHECKED,
      },
      {
        question: "Can I work while I study in Australia?",
        answer: "You can work up to 48 hours a fortnight while your course is running and unlimited hours in breaks.",
        source: AU_500,
        checked: CHECKED,
      },
    ],
    officialLinks: [
      { label: "Australian Home Affairs: Student visa, subclass 500", url: AU_500 },
      { label: "Australian Home Affairs: work visa after your degree, subclass 485", url: AU_485 },
      { label: "Australian High Commission in Pakistan: visas", url: AU_PAKISTAN },
    ],
    tags: ["post-study-work", "short-degree"],
    finderCountry: "AU",
    costCalculator: false,
    dateModified: CHECKED_NEW,
  },
  {
    slug: "europe",
    published: true,
    name: "Europe",
    shortName: "Europe",
    region: "Europe",
    labels: { findUniversities: "Find universities in Europe", talkToExpert: "Talk to a Europe expert", route: "Your Europe route, step by step" },
    title: "Study in Europe",
    intro: "Low or no tuition at many public universities, English-taught master's and a whole continent on your doorstep. Germany and Ireland are where most of our students start.",
    seo: {
      title: "Study in Europe from Pakistan | The Admission Architect",
      description:
        "Study in Europe from Pakistan: tuition-free public universities in Germany, 1-year master's degrees in Ireland, work rights, blocked accounts and visa steps.",
    },
    heroImage: { src: "/images/aa-eu.jpg", alt: "Brandenburg Gate, Berlin" },
    circleImage: { src: "/images/aa-circle-eu.jpg", alt: "Smiling student talking to friends on campus", position: "40% 30%" },
    lifeBand: { eyebrow: "Life in Europe", line: "Historic cities, culture and easy travel between countries.", photo: { src: "/images/aa-band-eu.jpg", position: "50% 55%" } },
    facts: [
      { key: "bachelorLength", label: "Bachelor's length", value: "3 to 4 years", note: "Usually 3 in Germany", ...UNSOURCED },
      { key: "masterLength", label: "Master's length", value: "1 to 2 years", note: "1 year in Ireland, 2 in Germany", ...UNSOURCED },
      { key: "intakes", label: "Main intakes", value: "Sep–Oct · Feb–Apr", note: "Winter and summer semesters", ...UNSOURCED },
      {
        key: "tuition",
        label: "Typical tuition",
        value: "Often free",
        note: "At most public universities in Germany. You pay a semester fee of €70 to €430.",
        source: DE_FINANCES,
        checked: CHECKED,
      },
      {
        key: "postStudyWork",
        label: "Work after study",
        value: "1 to 2 years",
        note: "Up to 18 months to find a job in Germany. 1 year in Ireland, or 2 after a master's.",
        source: DE_STAY,
        checked: CHECKED,
      },
    ],
    workRights: { text: "Germany: 140 full or 280 half days a year. Ireland: 20 hours a week in term", source: DE_WORK, checked: CHECKED },
    englishTest: {
      text: "Many master's degrees are taught in English. Most bachelor's degrees in Germany are taught in German.",
      ...UNSOURCED,
    },
    goodToKnow: [
      {
        title: "Germany: money to show",
        text: "Most students open a blocked account with €11,904 for the year, which is €992 a month.",
        source: DE_REQUIREMENTS,
        checked: CHECKED,
      },
      {
        title: "Germany: tuition exceptions",
        text: "Baden-Württemberg charges students from outside the EU €1,500 a semester, and some universities in Bavaria also charge fees.",
        source: DE_FINANCES,
        checked: CHECKED,
      },
      {
        title: "Working while you study",
        text: "In Germany you can work 140 full days or 280 half days a year. In Ireland you can work 20 hours a week in term time and 40 in the holidays.",
        source: IE_WORK,
        checked: CHECKED,
      },
      {
        title: "Language",
        text: "Many master's degrees are taught in English. Most bachelor's degrees in Germany are taught in German.",
        ...UNSOURCED,
      },
    ],
    fromPakistan: {
      visa: [
        {
          text: "For Germany, you apply for a student visa through the Federal Foreign Office's Consular Services Portal. The German missions in Pakistan are the Embassy in Islamabad and the Consulate General in Karachi.",
          source: DE_PAKISTAN,
          checked: CHECKED_NEW,
        },
      ],
      costsPkr: [],
    },
    steps: [
      { title: "Choose your country and course", text: "Use the university finder to compare courses in Europe." },
      { title: "English test & documents", text: "IELTS practice and your document vault." },
      { title: "Apply", text: "Uni-assist or direct applications, with your motivation letter reviewed by a mentor." },
      { title: "Funds and visa", text: "Blocked account or proof of funds, then the national student visa." },
    ],
    faq: [
      {
        question: "Is university free in Germany?",
        answer: "Most public universities in Germany charge no tuition. You pay a semester fee of €70 to €430. Baden-Württemberg charges students from outside the EU €1,500 a semester, and some universities in Bavaria also charge fees.",
        source: DE_FINANCES,
        checked: CHECKED,
      },
      {
        question: "How do Pakistani students apply for a German student visa?",
        answer: "Through the Federal Foreign Office's Consular Services Portal. The German missions in Pakistan are the Embassy in Islamabad and the Consulate General in Karachi.",
        source: DE_PAKISTAN,
        checked: CHECKED_NEW,
      },
      {
        question: "How long is a master's degree in Ireland?",
        answer: "Usually 1 year. After graduating you can stay for 1 year, or 2 years after a master's, to look for work.",
        ...UNSOURCED,
      },
      {
        question: "Can I work while I study in Europe?",
        answer: "In Germany you can work 140 full days or 280 half days a year. In Ireland you can work 20 hours a week in term time and 40 in the holidays.",
        source: IE_WORK,
        checked: CHECKED,
      },
    ],
    officialLinks: [
      { label: "German government: requirements for studying in Germany", url: DE_REQUIREMENTS },
      { label: "German embassy in Pakistan: student visa", url: DE_PAKISTAN },
      { label: "European Commission: student rules for Ireland", url: IE_WORK },
    ],
    tags: ["low-tuition", "post-study-work", "short-degree"],
    finderCountry: null,
    costCalculator: false,
    dateModified: CHECKED_NEW,
  },
];

/** Every destination, published or draft. lib.ts shows only the published ones. */
export const DESTINATIONS: readonly Destination[] = [...FIRST_DESTINATIONS, ...MORE_DESTINATIONS];
