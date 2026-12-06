/**
 * Countries for pickers: ISO 3166-1 two-letter code and English name, sorted by name.
 * Built on the server and passed to forms as data, so the browser shows exactly the same
 * list. Forms still send the 2-letter code.
 */
export type CountryOption = { code: string; name: string };

/** The 249 officially assigned ISO 3166-1 alpha-2 codes. */
const ISO_CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );

let cached: CountryOption[] | null = null;

export function countryOptions(): CountryOption[] {
  if (cached) return cached;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  cached = ISO_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, "en"));
  return cached;
}

/** "GB" → "United Kingdom" from a list; unknown codes are shown as given. */
export function countryNameOf(code: string, options: readonly CountryOption[]): string {
  return options.find((option) => option.code === code.toUpperCase())?.name ?? code;
}

/** What someone typed or picked ("united kingdom", "gb") → its code, or null if it matches nothing. */
export function countryCodeFor(text: string, options: readonly CountryOption[]): string | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;
  const match = options.find((option) => option.name.toLowerCase() === value || option.code.toLowerCase() === value);
  return match?.code ?? null;
}
