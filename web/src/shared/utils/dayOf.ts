import { formatLocalizedDate, localeFromLanguage } from "@yasserzakywafaa/client-core";

/** A date as the reader writes it, with the time: takeoffs of one day are told apart. */
export const dayOf = (date: string, language: string): string =>
  formatLocalizedDate(new Date(date), localeFromLanguage(language), { dateStyle: "medium", timeStyle: "short" });
