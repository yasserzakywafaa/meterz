import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";
import { isolate } from "src/shared/utils/isolate";

/** Date and time in the reader's language and time zone, with Latin digits. */
export const useDateTimeFormat = () => {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(`${localeFromLanguage(i18n.language)}-u-nu-latn`, { dateStyle: "medium", timeStyle: "short" });
    return (iso: string) => isolate(format.format(new Date(iso)));
  }, [i18n.language]);
};
