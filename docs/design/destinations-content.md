# Destination pages: final content (student-facing)

Use this file as the content for `src/features/destinations/data/destinations.ts` (batch 2, Task 3). It replaces every `[bracketed]` placeholder for the five destination pages. Copy the text exactly; don't add figures that aren't here.

Rules for the page:
- No brackets in student-facing copy (owner, 2026-12-13).
- No sources, links to government pages or "checked on" dates on the student page. Those live in `destinations-sources.md` (staff only).
- One small line under the "Good to know" list on every page: "Visa rules and fees change. We check the latest rules with you before you apply."
- No admission or visa guarantees.

## Template change (small)

Add one optional section to the `Destination` type, shown after the key facts row:

```ts
goodToKnow: readonly { title: string; text: string }[]; // 4 items, simple cards or a 2x2 list
```

Cost band (`costCalculator: true`) stays UK only.

---

## UK  (`uk`)

- name: the UK
- title: Study in the UK
- intro: World-ranked universities, shorter degrees and a clear visa route. Here's what it takes, and how we help you get there.
- lifeBand: eyebrow "Life in the UK" · line "London, Manchester, Edinburgh: cities built for students." (London video, as in the mockup)
- costCalculator: true

Key facts

| label | value | note |
|---|---|---|
| Bachelor's length | 3 years | 4 in Scotland |
| Master's length | 1 year | Most taught courses |
| Main intakes | Sep · Jan | Some in May |
| Typical tuition | £10,000 to £26,000 | Per year for most classroom-based bachelor's degrees. Lab-based courses and medicine cost more. |
| Work after study | 18 months | Graduate Route for bachelor's and master's graduates applying from January 2027. 3 years after a PhD. |

Good to know
1. Money to show — On top of your first year's tuition, you show £1,570 a month for living costs in London or £1,203 a month elsewhere, for up to 9 months. The money must be in your account for 28 days in a row.
2. Visa costs — The Student visa costs £558 from outside the UK. You also pay the Immigration Health Surcharge of £776 a year, which gives you access to the NHS.
3. Working while you study — At degree level you can usually work up to 20 hours a week in term time and full time in the holidays.
4. Timing — You can apply for your visa up to 6 months before your course starts. Decisions from outside the UK usually take about 3 weeks.

Steps (keep the mockup)
1. Shortlist courses — Use the university finder to compare courses in the UK.
2. English test & documents — IELTS practice and your document vault.
3. Apply direct or through UCAS — Personal statement review with a mentor.
4. CAS, funds and visa — Cost calculator and visa checklist.

---

## USA  (`usa`)

- name: the USA
- title: Study in the USA
- intro: Flexible degrees, huge choice and campuses with everything on site. Here's how the US system works, and how we help you through it.
- lifeBand: eyebrow "Life in the USA" · line "Big campuses, small college towns and cities that never sleep." (still photo: the USA postcard photo)
- costCalculator: false

Key facts

| label | value | note |
|---|---|---|
| Bachelor's length | 4 years | Choose your major as you go |
| Master's length | 1 to 2 years | Most take 2 years |
| Main intakes | Aug · Jan | Fall, in August, is the main intake |
| Typical tuition | About $45,000 | Average per year at private universities. Public universities often cost less. |
| Work after study | 12 months | Optional Practical Training, or OPT. Up to 24 more months for STEM degrees. |

Good to know
1. Your I-20 — Once you accept an offer, your university sends an I-20 form. It shows the cost of your first year and the money you need to prove you can pay it.
2. The visa interview — You pay the SEVIS fee and the visa fee, then attend an F-1 visa interview at the US embassy or consulate.
3. Working while you study — You can work on campus up to 20 hours a week while classes are running, and full time in breaks.
4. Scholarships — Many US universities give merit scholarships to international students, so the price on the website is often not the price you pay.

Steps
1. Shortlist universities — Use the university finder to compare courses in the USA.
2. Tests & documents — English test practice and your document vault. Some courses also ask for the SAT or GRE.
3. Apply through the Common App or direct — Essays and personal statement reviewed with a mentor.
4. I-20 and F-1 visa — Funds checklist and visa interview preparation.

---

## Canada  (`canada`)

- name: Canada
- title: Study in Canada
- intro: Welcoming cities, respected universities and colleges, and a clear path to work after you graduate. Here's what it takes.
- lifeBand: eyebrow "Life in Canada" · line "Toronto, Vancouver, Montreal: safe, friendly and full of students." (still photo: the Canada postcard photo)
- costCalculator: false

Key facts

| label | value | note |
|---|---|---|
| Bachelor's length | 4 years | College diplomas take 1 to 3 years |
| Master's length | 1 to 2 years | Varies by course |
| Main intakes | Sep · Jan | Some in May |
| Typical tuition | CAD 41,746 | Average per year for international bachelor's students. Master's average CAD 24,028. |
| Work after study | Up to 3 years | Post-graduation work permit, based on your course length |

Good to know
1. Money to show — On top of your first year's tuition and travel, you show CAD 23,448 for a year of living costs, for applications from 1 September 2026.
2. Provincial attestation letter — Most students also need a letter from the province where they'll study. Your college or university helps you get it after you accept your offer.
3. Working while you study — You can work off campus up to 24 hours a week during classes and full time in scheduled breaks.
4. After you graduate — Any master's degree of at least 8 months can lead to a 3-year work permit. University graduates need an English level of CLB 7 to apply.

Steps
1. Shortlist programmes — Use the university finder to compare courses in Canada.
2. English test & documents — IELTS practice and your document vault.
3. Apply and accept your offer — Statement of purpose reviewed with a mentor.
4. Study permit — Funds checklist, attestation letter and visa checklist.

---

## Australia  (`australia`)

- name: Australia
- title: Study in Australia
- intro: Top universities, a great lifestyle and generous work rights during and after study. Here's how to get there.
- lifeBand: eyebrow "Life in Australia" · line "Sydney, Melbourne, Brisbane: sunshine, beaches and world-class campuses." (still photo: the Australia postcard photo)
- costCalculator: false

Key facts

| label | value | note |
|---|---|---|
| Bachelor's length | 3 years | An honours year adds 1 |
| Master's length | 1.5 to 2 years | Varies by course |
| Main intakes | Feb · Jul | Some in November |
| Typical tuition | AUD 36,000 to 50,000 | Per year for most bachelor's degrees. Varies by course and university. |
| Work after study | 2 to 3 years | Temporary Graduate visa, based on your degree. You must be 35 or under. |

Good to know
1. Visa cost — The Student visa, subclass 500, costs AUD 2,500.
2. Money to show — You show at least AUD 29,710 for a year of living costs, plus your tuition and travel.
3. Working while you study — You can work up to 48 hours a fortnight while your course is running and unlimited hours in breaks.
4. Health cover — You need Overseas Student Health Cover for your whole stay. Your university can arrange it for you.

Steps
1. Shortlist courses — Use the university finder to compare courses in Australia.
2. English test & documents — IELTS practice and your document vault.
3. Apply and get your CoE — Statement and application reviewed with a mentor. Your university sends a Confirmation of Enrolment once you accept.
4. Student visa — Funds checklist, health cover and visa checklist.

---

## Europe  (`europe`)

- name: Europe
- title: Study in Europe
- intro: Low or no tuition at many public universities, English-taught master's and a whole continent on your doorstep. Germany and Ireland are where most of our students start.
- lifeBand: eyebrow "Life in Europe" · line "Berlin, Munich, Dublin: history, culture and easy travel." (still photo: the Europe postcard photo)
- costCalculator: false

Key facts

| label | value | note |
|---|---|---|
| Bachelor's length | 3 to 4 years | Usually 3 in Germany |
| Master's length | 1 to 2 years | 1 year in Ireland, 2 in Germany |
| Main intakes | Sep–Oct · Feb–Apr | Winter and summer semesters |
| Typical tuition | Often free | At most public universities in Germany. You pay a semester fee of €70 to €430. |
| Work after study | 1 to 2 years | Up to 18 months to find a job in Germany. 1 year in Ireland, or 2 after a master's. |

Good to know
1. Germany: money to show — Most students open a blocked account with €11,904 for the year, which is €992 a month.
2. Germany: tuition exceptions — Baden-Württemberg charges students from outside the EU €1,500 a semester, and some universities in Bavaria also charge fees.
3. Working while you study — In Germany you can work 140 full days or 280 half days a year. In Ireland you can work 20 hours a week in term time and 40 in the holidays.
4. Language — Many master's degrees are taught in English. Most bachelor's degrees in Germany are taught in German.

Steps
1. Choose your country and course — Use the university finder to compare courses in Europe.
2. English test & documents — IELTS practice and your document vault.
3. Apply — Uni-assist or direct applications, with your motivation letter reviewed by a mentor.
4. Funds and visa — Blocked account or proof of funds, then the national student visa.
