/** SRD 4.6 choices shared by the server and the forms. */
export const LEVELS = ["bachelors", "masters", "phd"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = { bachelors: "Bachelor's", masters: "Master's", phd: "PhD" };

export const FEE_CURRENCIES = ["PKR", "USD", "GBP", "EUR", "CAD", "AUD"] as const;
export type FeeCurrency = (typeof FEE_CURRENCIES)[number];

/** UNI-04 */
export const MAX_FAVOURITES = 50;
export const MAX_SHORTLIST = 50;
/** UNI-01 */
export const MAX_RESULTS = 50;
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
  IT: "Italy",
  SE: "Sweden",
  FI: "Finland",
  MY: "Malaysia",
  TR: "Turkey",
  AE: "United Arab Emirates",
  CN: "China",
  KR: "South Korea",
  JP: "Japan",
  HU: "Hungary",
  PK: "Pakistan",
};

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export const FIT_LABELS = { reach: "Reach", target: "Target", safe: "Safe", unknown: "Fit unknown" } as const;
