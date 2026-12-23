import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";

/** Numbers in the reader's language, with Latin digits (as on drawings and in tender documents). */
export const useNumberFormat = (digits = 2) => {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const format = new Intl.NumberFormat(`${localeFromLanguage(i18n.language)}-u-nu-latn`, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    return (value: number) => format.format(value);
  }, [i18n.language, digits]);
};
