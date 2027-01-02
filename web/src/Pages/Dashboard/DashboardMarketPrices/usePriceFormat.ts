import { localeFromLanguage } from "@yasserzakywafaa/client-core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Prices, days and country names in the reader's language, with Latin digits. */
export const usePriceFormat = () => {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const locale = `${localeFromLanguage(i18n.language)}-u-nu-latn`;
    const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    const fine = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
    const names = new Intl.DisplayNames(locale, { type: "region" });
    return {
      money: (n: number) => (n >= 100 ? whole : fine).format(n),
      percent: (n: number) => percent.format(n / 100),
      /** a day as YYYY-MM-DD; what cannot be read stays as the source wrote it */
      day: (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : date.format(new Date(iso))),
      country: (code: string) => names.of(code) ?? code,
      unitLabel: (unit: string) => (unit === "m3" ? "m³" : "t"),
    };
  }, [i18n.language]);
};
