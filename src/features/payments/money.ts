import type { Currency } from "./constants/payment.constants";

/** Every supported currency has 2 decimal places (paisa, cents, pence). */
const MINOR_PER_MAJOR = 100;

/** "1,500.50" → 150050. Returns null for anything that isn't a plain positive amount. */
export function toMinor(major: string | number): number | null {
  const text = String(major).trim().replace(/,/g, "");
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) return null;
  const [whole = "0", fraction = ""] = text.split(".");
  return Number(whole) * MINOR_PER_MAJOR + Number(fraction.padEnd(2, "0"));
}

export function formatMoney(amountMinor: number, currency: Currency | string): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amountMinor / MINOR_PER_MAJOR);
}
