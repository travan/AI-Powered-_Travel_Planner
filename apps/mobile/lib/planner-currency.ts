import type { CurrencyQuote } from "@travel/types";
import { mobileApiUrl } from "./api";

export async function getPlannerCurrencyQuote(from: string, to: string): Promise<CurrencyQuote> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  let response: Response;
  try {
    response = await fetch(
      mobileApiUrl(`/api/currency/quote?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
      { headers: { Accept: "application/json" }, signal: controller.signal },
    );
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error("Exchange rate unavailable.");
  const quote = await response.json() as CurrencyQuote;
  let sourceIsValid = false;
  try {
    const source = new URL(quote.source_url);
    sourceIsValid = source.protocol === "https:" || source.protocol === "http:";
  } catch {
    sourceIsValid = false;
  }
  if (quote.from !== from || quote.to !== to || !Number.isFinite(quote.rate) ||
      quote.rate <= 0 || !Number.isFinite(Date.parse(quote.updated_at)) ||
      !Number.isFinite(Date.parse(quote.expires_at)) || Date.parse(quote.expires_at) <= Date.now() || !sourceIsValid) {
    throw new Error("Exchange rate unavailable.");
  }
  return quote;
}

export function convertPlannerAmount(value: string, quote: CurrencyQuote): string {
  if (!value.trim()) return "";
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Invalid amount.");
  const digits = new Intl.NumberFormat("en", {
    style: "currency",
    currency: quote.to,
  }).resolvedOptions().maximumFractionDigits ?? 2;
  const scale = 10 ** digits;
  const converted = Math.round((amount * quote.rate + Number.EPSILON) * scale) / scale;
  if (!Number.isFinite(converted)) throw new Error("Invalid converted amount.");
  return String(converted);
}

export function currencyQuoteSource(quote: CurrencyQuote): string {
  try {
    return new URL(quote.source_url).hostname;
  } catch {
    return quote.source_url;
  }
}
