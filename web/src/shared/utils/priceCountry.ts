/** The country whose market prices this reader looks at: the one chosen last, else the one of the browser, else Egypt. */
const KEY = "meterz.marketPrices.country";
/** As in server/src/services/marketPrices/catalog.ts. */
export const PRICE_COUNTRIES = ["EG", "SA", "AE", "QA", "KW", "OM", "BH", "JO", "GB", "DE", "FR", "US"];

export const countryOf = (languages: readonly string[]) => languages.map((l) => l.slice(l.lastIndexOf("-") + 1)).find((r) => PRICE_COUNTRIES.includes(r));

export const readPriceCountry = (): string => {
  try {
    return localStorage.getItem(KEY) || countryOf(navigator.languages) || "EG";
  } catch {
    return "EG";
  }
};

export const keepPriceCountry = (country: string) => {
  try {
    localStorage.setItem(KEY, country);
  } catch {
    // asked again next time
  }
};
