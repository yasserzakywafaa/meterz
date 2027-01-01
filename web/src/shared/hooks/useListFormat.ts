import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";

/** "slabs, beams and stairs" in the reader's language. */
export const useListFormat = () => {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const format = new Intl.ListFormat(localeFromLanguage(i18n.language), { type: "conjunction" });
    return (items: string[]) => format.format(items);
  }, [i18n.language]);
};
