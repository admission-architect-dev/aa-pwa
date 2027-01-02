# "Find my right fit": back-end contract for the screens

Phase 1 of Shah's guide (17 Dec 2026). Built in PRs #117–#121 and live on production since 18 Dec.
This page lists the field names and response shapes the quiz and results screens use.
**Store and send the keys** (`fsc_alevels`); **show the labels** ("FSc / ICS / A-Levels"). Labels can change without any data change.

All four are Server Actions in `src/features/university-finder/server/actions.ts`, for signed-in users.
Each returns the shared result shape `{ ok: true, data } | { ok: false, error }`, like every other action.

| Action | Use it for |
|---|---|
| `getFinderQuiz()` | Which screen to show, and filling in "Edit my answers" |
| `saveFinderQuiz({ answers, complete })` | Saving after each step, and finishing the quiz |
| `getRightFitResults({ group, page, sort, filters })` | The results page |
| `getCostGuide({ qualification })` | The "Don't know" budget step |

Counsellors and admins: `getStudentFinderQuiz({ studentId })` returns the same `{ quiz }` for a student they can see.

## 1. Quiz answers (saved on the student profile)

| Field | Type | Keys (label) |
|---|---|---|
| `qualification` | key or `null` | `matric_olevels` (Matric / O-Levels), `fsc_alevels` (FSc / ICS / A-Levels), `bachelors` (Bachelor's), `other` (Other) |
| `result` | text or `null`, up to 60 characters | Percentage or grades exactly as typed, e.g. `"78%"`, `"AAB"` |
| `interests` | list of keys | `computers_tech` (Computers & tech), `business`, `health`, `engineering`, `art_design` (Art & design), `law_politics` (Law & politics), `science`, `not_sure` (Not sure) |
| `budgetBand` | key or `null` | `under_30_lakh`, `30_60_lakh`, `60_lakh_1_crore`, `over_1_crore`, `dont_know`. Per year, PKR, **including living costs** |
| `scholarshipNeed` | key or `null` | `yes`, `nice_to_have`, `no` |
| `englishTest` | key or `null` | `have_score`, `not_yet`, `planning`. With `have_score`, the score is the existing IELTS field on the profile, not a new one |
| `anyCountry` | `true` / `false` | `true` means "Any". Then `countries` is empty |
| `countries` | list of two-letter codes | e.g. `["GB", "AU"]` |
| `priorities` | list of keys, **at most 2** | `lowest_cost`, `shorter_course`, `placement_year`, `work_rights` (Work rights after study), `big_city`, `start_soon` |
| `preferredStart` | key or `null` | `2027-09` (Sept 2027), `2028-01` (Jan 2028), `not_sure` |
| `completedAt` | ISO date text or `null` | Read-only. Set by the server, from the app clock, when the quiz is first finished |

The keys come from `src/features/profiles/constants/finder-quiz.constants.ts`. Import the label maps from there rather than copying them.

### `getFinderQuiz()`

```json
{ "quiz": null }
```
`null` means the student never started. Otherwise it returns `{ "quiz": { ...the fields above } }`.

**Which screen** (guide step 6):
- `quiz` is `null`, or `quiz.completedAt` is `null`: show the quiz.
- `quiz.completedAt` is set: show the results.
- "Advanced search" is today's form and search, unchanged.

### `saveFinderQuiz({ answers, complete })`

- Send the answers so far with `complete: false` after each step. Every field is optional while in progress.
- Send `complete: true` on the last step. The server then checks the required answers and sets `completedAt`.
- "Edit my answers" sends the edited answers with `complete: true`. `completedAt` keeps its first date.
- It returns `{ "quiz": { ... } }`, the saved answers.
- Errors come back per field in the usual way (`VALIDATION_FAILED` with a list of `{ field, message }`), e.g. "Pick up to 2 priorities".
- Required for `complete: true`: `qualification`, at least one interest, `budgetBand`, `scholarshipNeed`, `englishTest`, countries or `anyCountry`, and `preferredStart`. `result` and `priorities` are optional.
- Not both: `not_sure` with other interests, or `anyCountry: true` with countries. Countries must be ones the finder offers.

## 2. Results: `getRightFitResults`

Input (all optional):

```json
{
  "group": "rated",
  "page": 1,
  "sort": "best_fit",
  "filters": { "city": "Manchester", "maxYears": 3, "placementYear": true, "foundationYear": false, "feeMinPkr": 0, "feeMaxPkr": 6000000, "fit": "target" }
}
```

| Field | Values |
|---|---|
| `group` | `rated` (default): Safe, Target and Reach. `unrated`: "Can't rate yet" |
| `sort` | `best_fit`, `lowest_fee`, `shortest`. Leave it out to use the sort the quiz priorities chose |
| `filters.fit` | `safe`, `target`, `reach`. Narrows the rated list only |
| `filters.feeMinPkr` / `feeMaxPkr` | Whole rupees per year. Courses without a known fee drop out when either is set |

The search itself (level, subjects, countries, budget, entry routes) comes from the saved answers on the server. The screen never builds it.

Output (example numbers):

```json
{
  "quizDone": true,
  "group": "rated",
  "page": 1,
  "pageSize": 50,
  "counts": { "rated": 412, "unrated": 1443, "safe": 120, "target": 200, "reach": 92 },
  "results": [ { "...": "the same course fields as today's finder cards", "fit": "target", "score": 0.71, "reasons": [] } ]
}
```

If the quiz isn't finished, the output is `{ "quizDone": false }`: show the quiz.

- Unrated courses never appear in the `rated` group.
- Within a group, courses whose title matches the student's subject come first, then subject matches, then the rest.

### `reasons`: "Why this fits you"

These are structured data, not sentences, so the wording lives on the screen. A rated course has 2–4 reasons.
- `result` sets the icon: `met` ✔, `close` / `missing` ⚠, `not_met` ✖, `unknown` (say we don't know), `feature` (a course feature).

| `type` | `result` | `values` |
|---|---|---|
| `grades` | `met`, `close`, `not_met`, `missing`, `unknown` | `{ studentPercent, minimumPercent }` (either can be `null`) |
| `budget` | `met`, `not_met`, `unknown` | `{ feePkr, budgetMaxPkr, compares: "tuition_only", budgetIncludesLiving: true }` |
| `english` | `met`, `missing`, `not_met`, `unknown` | `{ requiredIelts, studentIelts }` |
| `placement_year` | `feature` | `{}` |
| `foundation_route` | `feature` | `{ entryRoute }` |

**Must-dos on the screen:**
- **Budget wording (risk R145):** we only know tuition, but the quiz budget includes living costs. So `budget: met` means "tuition alone is inside your budget". The screen must say **tuition only**, e.g. "Tuition fits your budget (living costs not included)". Never "Fee is inside your budget" on its own, and never a guessed living cost.
- **`unknown`** always means our data is missing a value. Say so ("We don't have this course's IELTS requirement yet"). Never fill in a number.
- **No provider names, internal notes or "verified from" text.** None are sent, and none should be added.

## 3. Cost guide: `getCostGuide({ qualification })`

Use it when the student picks `dont_know` for the budget. Pass their `qualification` so the ranges match the levels they'd see. Example numbers:

```json
{
  "countries": [
    { "country": "GB", "status": "ok", "lowPkr": 5200000, "typicalPkr": 7400000, "courses": 3120, "freeCourses": 0 },
    { "country": "DE", "status": "no_tuition", "courses": 6, "freeCourses": 140 },
    { "country": "AU", "status": "not_enough_data", "courses": 4 }
  ]
}
```

- `lowPkr` is the 10th percentile and `typicalPkr` the median of real yearly **tuition** in our catalogue, converted with the site's exchange rates. Again, tuition only.
- `courses` counts courses that charge tuition; `freeCourses` counts those with a confirmed fee of 0. The amounts never include the free ones. `no_tuition` means many free courses but too few that charge to give an amount.
- With `not_enough_data`, show "We're still collecting fees for this country". No number.
- It's cached for a few hours, so it needs no timer and refreshes on its own.

## Testing before release (from the guide)

As a student with:
- (a) an empty profile: shows the quiz;
- (b) a finished quiz with "Don't know" budget: shows the cost guide step, then results with no budget reasons;
- (c) a finished quiz with a real budget and IELTS;
- (d) Advanced search: works exactly as today.
