/**
 * The public virtual internships (/virtual-internships-for-students and its four course pages).
 * All course content is here, so a course can be edited without touching the layout.
 * The wording is the owner-approved design of 23 December 2026, with the AI class 1 and safeguarding text updated the same day: don't add claims or numbers.
 * The signed-in /internships module is a different feature.
 */

/** Shown once per course page, beside "Enrol now", and nowhere else on the site. */
export const INTERNSHIP_PRICE = "120 USD";

export type InternshipClass = { title: string; text: string; completedWork: string };
export type InternshipWeek = { title: string; classes: readonly [InternshipClass, InternshipClass] };

export type InternshipCourse = {
  /** The page address, and the enquiry form's utm_campaign. */
  slug: string;
  name: string;
  tagline: string;
  /** The final project, as named on the main page's card. */
  project: string;
  brief: string;
  deliver: string;
  present: string;
  outcomes: readonly string[];
  tools: readonly string[];
  weeks: readonly InternshipWeek[];
  seo: { title: string; description: string };
};

export const INTERNSHIP_COURSES: readonly InternshipCourse[] = [
  {
    slug: "artificial-intelligence",
    name: "Artificial Intelligence",
    tagline: "Understand how AI works, where it goes wrong, and how to use it well.",
    project: "A Smart AI User Guide for students",
    brief: "Students use AI every day, but few know when not to trust it. Research it, test it, and write a guide another student could really use.",
    deliver: "A 5-slide or one-page Smart AI User Guide: what AI is, 2 limits, 3 ways to use it well and 3 ways not to.",
    present: "A 3-minute team presentation, then questions.",
    outcomes: [
      "Explain AI in simple words",
      "Know where AI makes mistakes, and check its answers",
      "Use AI as a study partner, not a shortcut",
      "Spot fake images, cloned voices and AI-written scams",
      "Follow clear rules on when not to use AI",
    ],
    tools: ["Teachable Machine", "Canva", "Google Slides", "Google Colab (mentor demo)"],
    weeks: [
      {
        title: "Meet AI and its limits",
        classes: [
          { title: "What is AI and how does it learn?", text: "Teach a computer to recognise everyday objects, such as a pen or a cup, then test it.", completedWork: "AI in My Day list and your trained AI model" },
          { title: "What AI gets wrong", text: "Test a chatbot with tricky questions and check every answer against a trusted source.", completedWork: "AI Mistakes Log" },
        ],
      },
      {
        title: "Stay safe and learn with AI",
        classes: [
          { title: "Fake content, scams and privacy", text: "Play Spot the Fake with edited and AI-made images and messages.", completedWork: "Spot the Fake checklist" },
          { title: "Use AI to learn better", text: "Build prompts that explain, quiz, summarise, plan and check your work.", completedWork: "My Prompt Cheat Sheet" },
        ],
      },
      {
        title: "Use AI well",
        classes: [
          { title: "AI for ideas, writing and everyday life", text: "Practise useful, honest ways AI can help, and make the final choice yourself.", completedWork: "My 5 Best Uses of AI card" },
          { title: "How you should not use AI", text: "Sort real situations into do and don't, and agree the lines not to cross.", completedWork: "My AI Rules poster" },
        ],
      },
      {
        title: "AI and your future",
        classes: [
          { title: "AI, careers and skills for the future", text: "Watch a mentor build with AI, then plan a career you like.", completedWork: "Future Me career card" },
          { title: "Final project showcase", text: "Present your Smart AI User Guide with your team.", completedWork: "Finished guide, portfolio and certificate" },
        ],
      },
    ],
    seo: {
      title: "Artificial Intelligence virtual internship, ages 13 to 18",
      description: "A four-week online internship in Artificial Intelligence for ages 13 to 18. Learn how AI works and where it goes wrong, and write a Smart AI User Guide.",
    },
  },
  {
    slug: "data-science",
    name: "Data Science",
    tagline: "Collect real data, turn it into clear charts and explain what it means.",
    project: "3 insights from real data",
    brief: "Run your own survey, clean the results and find out something true. Then explain it so clearly that someone could act on it.",
    deliver: "A 3-slide report with 3 insights: what you asked, what you found and why it matters.",
    present: "A 3-minute team presentation, then questions.",
    outcomes: [
      "Collect and organise simple data",
      "Choose the right chart and label it clearly",
      "Find useful facts in a dataset",
      "Spot charts that mislead people",
      "Tell a clear story with numbers",
    ],
    tools: ["Google Forms", "Google Sheets", "Canva or Google Slides", "Google Colab (mentor demo)"],
    weeks: [
      {
        title: "What is data?",
        classes: [
          { title: "Data is everywhere", text: "Find data in daily life and build a short class survey.", completedWork: "A live survey collecting answers" },
          { title: "Organising data", text: "Sort, filter and fix typos and duplicates in your real results.", completedWork: "A cleaned data sheet" },
        ],
      },
      {
        title: "Charts",
        classes: [
          { title: "Making charts", text: "Turn rows of numbers into bar, line and pie charts.", completedWork: "2 clear charts" },
          { title: "Honest and misleading charts", text: "Find the trick in bad charts from ads and news, then fix one.", completedWork: "Fix the Chart: before and after" },
        ],
      },
      {
        title: "Finding answers",
        classes: [
          { title: "Quick facts from data", text: "Use totals, averages and counts to find what matters.", completedWork: "3 Facts From Our Data card" },
          { title: "Explore a fun dataset", text: "Ask 3 questions of a cricket, football, music or games dataset.", completedWork: "3 questions with 3 answers" },
        ],
      },
      {
        title: "Telling the story",
        classes: [
          { title: "Data storytelling and careers", text: "Build your report and see the tools professionals use.", completedWork: "Draft presentation" },
          { title: "Final project showcase", text: "Present your 3 insights with your team.", completedWork: "Finished report, portfolio and certificate" },
        ],
      },
    ],
    seo: {
      title: "Data Science virtual internship, ages 13 to 18",
      description: "A four-week online internship in Data Science for ages 13 to 18. Collect real data, turn it into clear charts and present three insights with your team.",
    },
  },
  {
    slug: "blockchain",
    name: "Blockchain",
    tagline: "Understand the idea behind the buzzwords, and stay safe online.",
    project: "A real-world use case pitch",
    brief: "Many ideas claim to need a blockchain. Pick one real problem, work out whether a blockchain truly helps, and be honest about the risk.",
    deliver: "A 3-slide pitch: the problem, how a blockchain helps, and one risk.",
    present: "A 3-minute team pitch, then questions.",
    outcomes: [
      "Explain in simple words how a blockchain keeps records safe",
      "Name real uses, such as certificates and food tracking",
      "Judge when a blockchain isn't needed",
      "Recognise common crypto scams",
      "Protect passwords and private information",
    ],
    tools: ["Online blockchain demo", "Google Slides", "Canva", "Remix (mentor demo)"],
    weeks: [
      {
        title: "Trust and records",
        classes: [
          { title: "Why trust matters", text: "Keep a shared class ledger, then see what happens when someone cheats.", completedWork: "One keeper vs everyone keeps a copy drawing" },
          { title: "What is a blockchain?", text: "Add blocks in an online demo, change one and watch the chain break.", completedWork: "A labelled block and chain diagram" },
        ],
      },
      {
        title: "Digital money and safety",
        classes: [
          { title: "Digital money and wallets", text: "Learn how keys work and why you never share them. No wallets are set up.", completedWork: "Wallet Safety Checklist poster" },
          { title: "Looking at a real blockchain", text: "Watch a mentor read real blocks and transactions.", completedWork: "What I Saw notes" },
        ],
      },
      {
        title: "Real uses and risks",
        classes: [
          { title: "Real uses of blockchain", text: "Play Blockchain or Not? with your team.", completedWork: "Blockchain or Not? answer sheet" },
          { title: "Scams and risks", text: "Spot fake giveaways, fake support and get-rich-quick traps.", completedWork: "Scam Red Flags list" },
        ],
      },
      {
        title: "Future and final project",
        classes: [
          { title: "Careers, platforms and project time", text: "Choose your use case and prepare the pitch.", completedWork: "Draft pitch" },
          { title: "Final project showcase", text: "Pitch your use case with your team.", completedWork: "Finished pitch, portfolio and certificate" },
        ],
      },
    ],
    seo: {
      title: "Blockchain virtual internship, ages 13 to 18",
      description: "A four-week online internship in Blockchain for ages 13 to 18. Learn how a blockchain works, stay safe online and pitch a real-world use case as a team.",
    },
  },
  {
    slug: "business-entrepreneurship",
    name: "Business and Entrepreneurship",
    tagline: "Find a problem. Build a solution. Pitch it.",
    project: "A pitch to a panel of mentors",
    brief: "Find a problem people around you really have, test your idea with 5 real people, work out the money and pitch it to a panel.",
    deliver: "A brand, a profit worksheet and a 5-slide pitch deck for a practice business.",
    present: "A 3-minute pitch to a panel of mentors, then 2 minutes of questions.",
    outcomes: [
      "Spot a problem worth solving",
      "Test an idea with real people",
      "Understand cost, price and profit",
      "Build a simple brand",
      "Pitch with confidence",
    ],
    tools: ["Canva", "Google Slides", "Google Forms", "Profit worksheet"],
    weeks: [
      {
        title: "From problem to idea",
        classes: [
          { title: "Spotting problems", text: "List everyday problems at school and home, and choose one.", completedWork: "Problem Card" },
          { title: "Test your idea", text: "Write 3 questions and ask 5 real people.", completedWork: "What I Learned summary" },
        ],
      },
      {
        title: "Money and brand",
        classes: [
          { title: "Cost, price and profit", text: "Play the lemonade-stand game, then price your own idea.", completedWork: "Profit worksheet" },
          { title: "Build your brand", text: "Choose a name, slogan and colours, and design a logo.", completedWork: "Logo and brand card" },
        ],
      },
      {
        title: "Marketing and pitching",
        classes: [
          { title: "Marketing and honest advertising", text: "Work out who your customer is and make sample posts.", completedWork: "3 finished social posts" },
          { title: "The elevator pitch", text: "Explain your idea in 30 seconds and practise with feedback.", completedWork: "A rehearsed 30-second pitch" },
        ],
      },
      {
        title: "Teamwork and final pitch",
        classes: [
          { title: "Money habits, teamwork and online business", text: "Agree team roles and finish your deck.", completedWork: "Finished pitch deck" },
          { title: "Pitch Day", text: "Present your business to a panel of mentors.", completedWork: "Finished deck, portfolio and certificate" },
        ],
      },
    ],
    seo: {
      title: "Business and Entrepreneurship internship, ages 13 to 18",
      description: "A four-week online internship in Business and Entrepreneurship for ages 13 to 18. Find a problem, build a solution and pitch it to a panel of mentors.",
    },
  },
];

export function getInternshipCourse(slug: string): InternshipCourse | undefined {
  return INTERNSHIP_COURSES.find((course) => course.slug === slug);
}

export const VIRTUAL_INTERNSHIP_FAQ = [
  { question: "What type of programme is this?", answer: "It is an educational, project-based internship run by The Admission Architect for students aged 13 to 18. It is not paid employment or a placement with another company." },
  { question: "Do I need any experience?", answer: "No. You don't need to code. Mentors show live how professionals do it, and you use free tools." },
  { question: "What do I need?", answer: "A laptop or tablet, a browser and an internet connection. Some activities need a Google account, so a parent should agree to that first." },
  { question: "When does it start?", answer: "Your consultant confirms the class dates and times with you." },
  { question: "How do we pay?", answer: "Not on this website. A consultant contacts you, answers your questions and agrees the payment with your parent." },
  { question: "Does it guarantee a university place?", answer: "No. It gives you real work to talk about in your applications, but no one can promise an offer." },
] as const;

export const INTERNSHIP_SAFEGUARDING = [
  "Every class is supervised by a mentor and recorded",
  "No private one-to-one chats between mentors and students",
  "First names only when work is shown to others",
  "No personal details or photos of students go into AI tools",
  "Parents get a short weekly update",
] as const;

export const INTERNSHIP_ASSESSMENT = [
  { label: "Final project", percent: 40 },
  { label: "Weekly tasks", percent: 30 },
  { label: "Participation", percent: 30 },
] as const;

export const INTERNSHIP_VALUE = [
  { title: "Evidence of genuine interest", text: "It shows that a student has explored a field beyond their school subjects." },
  { title: "Something specific to write about", text: "A finished project gives clear examples for personal statements, applications and interviews." },
  { title: "Skills that exams rarely measure", text: "Students practise teamwork, meeting deadlines, using feedback and presenting to others." },
  { title: "A better-informed choice", text: "Trying a field early helps students choose their subjects, and later their degree, with more confidence." },
] as const;

export const INTERNSHIP_STAGES = [
  { when: "Week 1", title: "Project brief", text: "Students receive their project brief, join a small team and begin their first tasks." },
  { when: "Weeks 1 to 3", title: "Supervised project work", text: "Two live classes a week. Each class ends with a completed piece of work that goes into the student's portfolio." },
  { when: "Weeks 2 to 4", title: "Mentor review", text: "A mentor gives feedback on the weekly tasks, and teams use it to improve their project." },
  { when: "Week 4", title: "Final presentation", text: "Teams present their finished project live and answer questions." },
] as const;

/** The programme facts on the main page. */
export const INTERNSHIP_PROGRAMME_FACTS = [
  { label: "Duration", value: "4 weeks, online" },
  { label: "Live classes", value: "8 classes of 60 to 75 minutes" },
  { label: "Entry", value: "Ages 13 to 18, no experience needed" },
  { label: "Assessment", value: "Final project, weekly tasks and participation" },
  { label: "On completion", value: "Certificate and project portfolio" },
] as const;

/** The "At a glance" box on every course page. */
export const INTERNSHIP_AT_A_GLANCE = [
  { label: "Length", value: "4 weeks" },
  { label: "Live classes", value: "8, two a week" },
  { label: "Each class", value: "60 to 75 minutes" },
  { label: "Where", value: "Online" },
  { label: "On completion", value: "Certificate" },
  { label: "Start dates", value: "Confirmed by your consultant" },
] as const;

/** The ready WhatsApp message. It never mentions the price. */
export function internshipMessage(course?: InternshipCourse): string {
  const opening = course ? `Hello, I'd like to enrol in the ${course.name} virtual internship.` : "Hello, I'd like help choosing a virtual internship.";
  return `${opening}\nStudent's first name:\nStudent's age:\nCity:`;
}
