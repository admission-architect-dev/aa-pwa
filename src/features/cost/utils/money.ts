const POUNDS_PATTERN = /^(\d{1,6})(?:\.(\d{1,2}))?$/;

/** Exact pence from text like "19.99", with no floating point. Null when it isn't a valid amount. */
export function poundsToMinor(text: string): number | null {
  const match = POUNDS_PATTERN.exec(text.trim());
  if (!match) return null;
  const pence = (match[2] ?? "").padEnd(2, "0");
  return Number(match[1]) * 100 + Number(pence);
}

/** Pence as editable text, e.g. 1999 → "19.99". */
export function minorToPounds(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

/** Display money; whole amounts drop the pence. */
export function formatMoney(minor: number, currency: string): string {
  const digits = minor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 100);
}
