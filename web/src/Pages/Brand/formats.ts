import { localeFromLanguage } from "@yasserzakywafaa/client-core";

/** The formats table: written by the same functions the app uses, not by hand. */
export const FORMAT_LANGUAGES = ["en", "de", "fr", "ar"] as const;

const locale = (language: string) => `${localeFromLanguage(language)}-u-nu-latn`;

export const sampleQuantity = (language: string) =>
  `${new Intl.NumberFormat(locale(language), { minimumFractionDigits: 2 }).format(1234.5)} m³`;

export const sampleDate = (language: string) =>
  new Intl.DateTimeFormat(locale(language), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, 11, 23)),
  );
