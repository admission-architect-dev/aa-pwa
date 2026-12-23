import { LEVELS, type Level } from "./constants/university.constants";

type SearchParams = Record<string, string | string[] | undefined>;

const list = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/**
 * QA #35: the finder can open pre-filtered from a link, e.g.
 * `/university-finder?country=GB&country=IE&level=masters`. Only countries the finder
 * offers and known levels are used; anything else in the link is ignored.
 */
export function finderLinkFilters(params: SearchParams, offered: readonly string[]): { countries: string[]; level: Level | null } {
  const wanted = new Set(list(params.country).slice(0, 20).map((code) => code.trim().toUpperCase()));
  const level = list(params.level)[0]?.trim().toLowerCase();
  return {
    countries: offered.filter((code) => wanted.has(code)),
    level: (LEVELS as readonly string[]).includes(level ?? "") ? (level as Level) : null,
  };
}

/** The finder link for one country (destination pages). */
export function finderHrefFor(countryCode: string | null): string {
  return countryCode ? `/university-finder?country=${encodeURIComponent(countryCode)}` : "/university-finder";
}

/** Today's finder form. Plain `/university-finder` opens the "Find my right fit" quiz or its results. */
export const ADVANCED_SEARCH_HREF = "/university-finder?view=advanced";

/** Links that already open the finder with filters keep going straight to the form, as does `?view=advanced`. */
export function opensAdvancedSearch(params: SearchParams): boolean {
  return params.country !== undefined || params.level !== undefined || list(params.view)[0] === "advanced";
}
