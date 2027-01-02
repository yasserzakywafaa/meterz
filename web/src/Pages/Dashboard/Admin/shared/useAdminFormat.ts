import { localeFromLanguage } from "@yasserzakywafaa/client-core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Keeps Latin text whole inside an Arabic sentence. */
export const isolate = (text: string) => `\u2066${text}\u2069`;

/** Dates, dollars and durations of the admin pages, in the reader's language with Latin digits. */
export const useAdminFormat = () => {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const locale = `${localeFromLanguage(i18n.language)}-u-nu-latn`;
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
    const moment = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    const figure = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // in Arabic the sign and the amount stay together, left to right
    const arabic = i18n.language.startsWith("ar");
    const dollars = (digits: number) => new Intl.NumberFormat(arabic ? "en-US" : locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits });
    const [cents, mills] = [dollars(2), dollars(3)];
    const time = (unit: "second" | "minute") => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: unit === "minute" ? 1 : 0 });
    const [seconds, minutes] = [time("second"), time("minute")];
    return {
      comma: arabic ? "، " : ", ",
      day: (iso: string | null) => (iso ? day.format(new Date(iso)) : "–"),
      moment: (iso: string | null) => (iso ? moment.format(new Date(iso)) : "–"),
      whole: (n: number) => whole.format(n),
      figure: (n: number) => figure.format(n),
      usd: (n: number) => (arabic ? isolate(cents.format(n)) : cents.format(n)),
      usd3: (n: number) => (arabic ? isolate(mills.format(n)) : mills.format(n)),
      time: (ms: number) => (ms < 90_000 ? seconds.format(Math.max(ms ? 1 : 0, Math.round(ms / 1000))) : minutes.format(ms / 60_000)),
    };
  }, [i18n.language]);
};
