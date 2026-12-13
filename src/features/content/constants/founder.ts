/**
 * The founder's profile and message (approved wording, Dec 2026). Shown on /about
 * and, as the short profile, in the author box under every guide. Change the
 * words only with approval: tests pin them.
 */
export const FOUNDER = {
  id: "haider",
  name: "Haider",
  jobTitle: "Co-founder & CEO",
  /** Shown as the heading of the founder section and of the author box. */
  nameAndTitle: "Haider, Co-founder & CEO",
  profile:
    "Haider has spent 15 years in international student recruitment and admissions across Saudi Arabia, the UAE and Pakistan. He has guided 2,000+ students into universities in the UK, USA, Ireland, Europe, Australia and Malaysia, many of them with scholarships. He has worked directly with universities and language centres around the world, and co-founded The Admission Architect to give Pakistani students honest, independent advice.",
  highlights: ["15+ years in international admissions", "2,000+ students guided", "10+ countries", "Lahore-based, students worldwide"],
  message: {
    heading: "A message from our co-founder",
    paragraphs: [
      "When I started in this field, I saw too many talented students make expensive decisions with poor advice: the wrong course, the wrong country, or a university chosen because someone earned a commission on it.",
      "After 15 years and more than 2,000 students guided from Saudi Arabia, the UAE and Pakistan into universities around the world, I came home to Lahore with one aim: to give Pakistani families the kind of honest guidance I would want for my own brother or sister.",
      "At The Admission Architect, we don't push you towards any university. We look at your grades, your budget and your goals, and we build a plan that fits you. Some of that plan you can start today with our free tools; the rest we work on together, one step at a time.",
      "No one can promise you an offer or a visa. What we can promise is clarity, honesty and someone in your corner from your first question to the day you fly.",
    ],
    signOff: "Building futures, together.",
    signature: "Haider, Co-founder & CEO",
  },
  /** The founder section on /about; author links point here. */
  profilePath: "/about#founder",
} as const;
