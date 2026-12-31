/** SRD 4.6 choices shared by the server and the forms. */
/**
 * "foundation" is an International Foundation Year (pre-degree); "diploma" is an HND or a
 * Foundation Degree. Together with "Entry route" they cover students not eligible for direct entry.
 */
export const LEVELS = ["foundation", "diploma", "bachelors", "integrated_masters", "masters", "phd"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = {
  foundation: "Foundation year",
  diploma: "HND / Foundation degree",
  bachelors: "Bachelor's",
  // QA 17 Dec: 4–5 year undergraduate master's (MEng, MSci, MPharm…), entered after school like a bachelor's.
  integrated_masters: "Integrated Master's",
  masters: "Master's",
  phd: "PhD",
};

/** How a student gets onto the course (catalogue import, finder filter). */
export const ENTRY_ROUTES = ["direct", "includes_foundation", "foundation_available"] as const;
export type EntryRoute = (typeof ENTRY_ROUTES)[number];
export const ENTRY_ROUTE_LABELS: Record<EntryRoute, string> = {
  direct: "Direct entry",
  includes_foundation: "Includes foundation year",
  foundation_available: "Foundation year available",
};

/**
 * Tuition currencies. Every one needs an exchange rate setting (fx.*) so budgets can be compared:
 * UK (GBP), euro countries (EUR), Hungary (HUF), other Europe (CHF, SEK, NOK, DKK, PLN, CZK),
 * UAE (AED), USA (USD), New Zealand (NZD), Malaysia (MYR), Turkey (TRY), plus the original CAD, AUD and PKR.
 */
export const FEE_CURRENCIES = ["PKR", "USD", "GBP", "EUR", "CAD", "AUD", "AED", "HUF", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "NZD", "MYR", "TRY"] as const;
export type FeeCurrency = (typeof FEE_CURRENCIES)[number];

/** UNI-04 */
export const MAX_FAVOURITES = 50;
export const MAX_SHORTLIST = 50;
/** UNI-01 */
/** Results per page in the University Finder. */
export const MAX_RESULTS = 50;
/** Furthest page a search can ask for (100,000 courses at 50 a page). */
export const MAX_SEARCH_PAGE = 2_000;
/** UNI-02: a fee not checked for this long shows "check current fee". */
export const FEE_STALE_MONTHS = 12;

/** Display names for the configured country codes; unknown codes show as the code. */
export const COUNTRY_NAMES: Record<string, string> = {
  GB: "United Kingdom",
  US: "United States",
  CA: "Canada",
  AU: "Australia",
  NZ: "New Zealand",
  IE: "Ireland",
  DE: "Germany",
  NL: "Netherlands",
  FR: "France",
  ES: "Spain",
  IT: "Italy",
  PT: "Portugal",
  BE: "Belgium",
  AT: "Austria",
  CH: "Switzerland",
  SE: "Sweden",
  FI: "Finland",
  DK: "Denmark",
  NO: "Norway",
  PL: "Poland",
  CZ: "Czechia",
  HU: "Hungary",
  MY: "Malaysia",
  TR: "Turkey",
  AE: "United Arab Emirates",
  CN: "China",
  KR: "South Korea",
  JP: "Japan",
  PK: "Pakistan",
};

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export const FIT_LABELS = { reach: "Reach", target: "Target", safe: "Safe", unknown: "Fit unknown" } as const;

/**
 * Discover Uni data is HESA's, licensed under CC BY 4.0: credited under the finder results and in
 * the About page's data sources, never on individual course cards or shortlists.
 */
export const HESA_CREDIT = "Course information contains data from HESA (Discover Uni), licensed under CC BY 4.0. We have selected, reformatted and added to this data.";
export const HESA_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** The Australian course list is CRICOS data, licensed under CC BY 2.5 AU: credited wherever HESA is. */
export const CRICOS_CREDIT =
  "Australian course information contains data from CRICOS (Australian Government Department of Education), licensed under CC BY 2.5 AU. We have selected, reformatted and added to this data.";
export const CRICOS_LICENCE_URL = "https://creativecommons.org/licenses/by/2.5/au/";

/** Every data credit the licences ask for, in the order shown. */
export const DATA_CREDITS = [
  { credit: HESA_CREDIT, licence: "CC BY 4.0", licenceUrl: HESA_LICENCE_URL },
  { credit: CRICOS_CREDIT, licence: "CC BY 2.5 AU", licenceUrl: CRICOS_LICENCE_URL },
] as const;

/**
 * Integrated master's qualifications (QA 17 Dec). A course filed as a bachelor's or master's with one
 * of these qualification types is an "Integrated Master's" (catalogue import, one-time relabel script).
 * Not MPhil or MRes: those are postgraduate research degrees.
 */
export const INTEGRATED_MASTERS_QUALIFICATION = /^\s*(?:M(?:Eng|Sci|Pharm|Chem|Phys|Math|Maths|Comp|Biol|Biochem|Geog|Geol|EnvSci|Nurs|Optom|Psych|Arch|Des)\b|integrated master)/i;

/**
 * The catalogue feature that marks an integrated master's ("integrated master's (undergraduate)").
 * Discover Uni rows give "Degree" as the qualification type, so on production (18 Dec) this
 * feature, not the qualification, is what marks MEng, MPharm and the others.
 */
export const INTEGRATED_MASTERS_FEATURE = /\bintegrated master/i;

/**
 * Irtaza, 18 Dec: Scottish MAs ("MA(SocSci)", "MA (Hons)") are first degrees at bachelor's level,
 * even when the source data marks them as integrated master's. Matches a title starting with "MA",
 * never MArch, MSc or MAcc.
 */
export const SCOTTISH_UNDERGRADUATE_MA = /^\s*MA\b/i;

/**
 * Irtaza, 26 Dec (R155): a course the catalogue files as a Master's and that lasts this long or less is
 * a postgraduate degree (e.g. a 2-year MArch, ARB/RIBA Part 2), whatever its title. Integrated master's
 * degrees are entered after school and take 4 to 5 years.
 */
export const POSTGRADUATE_MASTERS_MAX_MONTHS = 24;
/** A qualification type that says "Integrated Master's" outright: it counts whatever the length. */
export const INTEGRATED_MASTERS_NAMED = /^\s*integrated master/i;

export function isIntegratedMasters(course: { level: Level; qualificationType: string | null; features: readonly string[]; name: string; durationMonths: number }): boolean {
  if (course.level !== "bachelors" && course.level !== "masters") return false;
  if (SCOTTISH_UNDERGRADUATE_MA.test(course.name)) return false;
  if (course.features.some((feature) => INTEGRATED_MASTERS_FEATURE.test(feature))) return true;
  const qualification = course.qualificationType ?? "";
  if (course.level === "masters" && course.durationMonths <= POSTGRADUATE_MASTERS_MAX_MONTHS) return INTEGRATED_MASTERS_NAMED.test(qualification);
  return INTEGRATED_MASTERS_QUALIFICATION.test(qualification);
}

/**
 * A course has a placement year when its features say so (catalogue "Course features" column).
 * Read at search time, so no stored field or backfill is needed.
 */
export const PLACEMENT_FEATURE = /placement|sandwich|year in industry|industrial (?:training|year)|work placement/i;
/** Entry routes that include or offer a foundation year. */
export const FOUNDATION_ROUTES = ["includes_foundation", "foundation_available"] as const;
