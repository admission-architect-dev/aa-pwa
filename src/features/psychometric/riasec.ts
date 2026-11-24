/**
 * PSY-01: RIASEC (Holland Codes) interest test. Scoring is a pure function of
 * the answers and the item bank, so it is unit tested and the same everywhere.
 */
export const RIASEC = ["R", "I", "A", "S", "E", "C"] as const;
export type RiasecType = (typeof RIASEC)[number];

/** Answer scale: 1 = strongly dislike … 5 = strongly like. */
export const SCALE = { min: 1, max: 5 } as const;
export const SCALE_LABELS = ["Strongly dislike", "Dislike", "Not sure", "Like", "Strongly like"] as const;

export type BankItem = { id: string; type: RiasecType; text: string };
export type ItemBank = { version: string; items: BankItem[] };

/**
 * Starter bank (7 activities per type, 42 items), written for this platform.
 * PLACEHOLDER: the SRD asks for the validated bank from the earlier app; load
 * it as a new version in the studio and re-run its validation profiles (R84).
 */
export const STARTER_BANK: ItemBank = {
  version: "starter-1",
  items: [
    ["R", "Build or repair things with tools"],
    ["R", "Work outdoors on a farm, site or in nature"],
    ["R", "Set up and fix computers, wiring or machines"],
    ["R", "Operate equipment or drive vehicles"],
    ["R", "Make things by hand, such as furniture or models"],
    ["R", "Do practical, physical work that shows a clear result"],
    ["R", "Work in a lab or workshop with instruments"],
    ["I", "Solve maths or logic puzzles"],
    ["I", "Find out why something happens through experiments"],
    ["I", "Read about science, medicine or technology"],
    ["I", "Analyse data to find patterns"],
    ["I", "Research a question in depth before deciding"],
    ["I", "Learn how the human body or the natural world works"],
    ["I", "Write computer programs to solve problems"],
    ["A", "Draw, paint, design or take photographs"],
    ["A", "Write stories, poems or articles"],
    ["A", "Act, sing, dance or play music"],
    ["A", "Design clothes, rooms, websites or products"],
    ["A", "Come up with original ideas without fixed rules"],
    ["A", "Make videos, podcasts or social media content"],
    ["A", "Visit galleries, theatres or concerts"],
    ["S", "Teach or explain things to other people"],
    ["S", "Help people with personal problems"],
    ["S", "Care for people who are ill, young or elderly"],
    ["S", "Volunteer for a community or charity project"],
    ["S", "Work in a team where everyone supports each other"],
    ["S", "Listen to people and give advice"],
    ["S", "Organise activities that bring people together"],
    ["E", "Lead a team or a project"],
    ["E", "Start my own business"],
    ["E", "Persuade people to agree with an idea or buy something"],
    ["E", "Negotiate a deal"],
    ["E", "Speak in front of a group"],
    ["E", "Make decisions that affect other people"],
    ["E", "Compete to reach ambitious targets"],
    ["C", "Keep records, files or accounts in order"],
    ["C", "Work with numbers in spreadsheets"],
    ["C", "Follow clear procedures and check details"],
    ["C", "Plan schedules and budgets"],
    ["C", "Check documents for mistakes"],
    ["C", "Organise information so it is easy to find"],
    ["C", "Work in an office with a clear routine"],
  ].map(([type, text], index) => ({ id: `q${String(index + 1).padStart(2, "0")}`, type: type as RiasecType, text: text as string })),
};

export type RiasecScores = Record<RiasecType, number>;
export type RiasecResult = { scores: RiasecScores; percent: RiasecScores; code: string };

/** Checks an answer set against a bank: every item once, each answer on the scale. */
export function answerProblems(bank: ItemBank, answers: Record<string, number>): string[] {
  const problems: string[] = [];
  for (const item of bank.items) {
    const value = answers[item.id];
    if (value === undefined) problems.push(`${item.id}: missing`);
    else if (!Number.isInteger(value) || value < SCALE.min || value > SCALE.max) problems.push(`${item.id}: not on the 1–5 scale`);
  }
  for (const id of Object.keys(answers)) if (!bank.items.some((item) => item.id === id)) problems.push(`${id}: not in this test`);
  return problems;
}

/**
 * Sums each type's answers; percent = share of that type's possible range.
 * The code is the three highest types; ties keep the fixed R-I-A-S-E-C order,
 * so the same answers always give the same code.
 */
export function scoreRiasec(bank: ItemBank, answers: Record<string, number>): RiasecResult {
  const problems = answerProblems(bank, answers);
  if (problems.length > 0) throw new Error(`Invalid answers: ${problems.slice(0, 3).join("; ")}`);
  const scores = Object.fromEntries(RIASEC.map((type) => [type, 0])) as RiasecScores;
  const counts = Object.fromEntries(RIASEC.map((type) => [type, 0])) as RiasecScores;
  for (const item of bank.items) {
    scores[item.type] += answers[item.id]!;
    counts[item.type] += 1;
  }
  const percent = Object.fromEntries(
    RIASEC.map((type) => {
      const count = counts[type];
      const span = count * (SCALE.max - SCALE.min);
      return [type, span === 0 ? 0 : Math.round(((scores[type] - count * SCALE.min) / span) * 100)];
    }),
  ) as RiasecScores;
  const code = [...RIASEC]
    .sort((a, b) => percent[b] - percent[a] || scores[b] - scores[a] || RIASEC.indexOf(a) - RIASEC.indexOf(b))
    .slice(0, 3)
    .join("");
  return { scores, percent, code };
}

/** A bank must have items of every type and unique ids. */
export function bankProblems(bank: ItemBank): string[] {
  const problems: string[] = [];
  const ids = bank.items.map((item) => item.id);
  if (new Set(ids).size !== ids.length) problems.push("Item ids must be unique.");
  for (const type of RIASEC) if (!bank.items.some((item) => item.type === type)) problems.push(`No items for ${type}.`);
  return problems;
}
