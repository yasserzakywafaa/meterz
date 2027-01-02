import { arSD, deDE, frFR } from "@mui/x-data-grid/locales";
import { useTranslation } from "react-i18next";

type GridText = (typeof deDE)["components"]["MuiDataGrid"]["defaultProps"]["localeText"];
const of = (locale: typeof deDE): GridText => locale.components.MuiDataGrid.defaultProps.localeText;
const TEXTS: Record<string, GridText> = {
  // Latin digits like every other number in the app
  ar: { ...of(arSD), paginationDisplayedRows: ({ from, to, count }) => `\u200E${from}–${to}\u200E من ${count}` },
  de: of(deDE),
  fr: of(frFR),
};

/** The words of a data grid itself ("Rows per page", the column menu) in the reader's language. */
export const useGridText = () => TEXTS[useTranslation().i18n.language.slice(0, 2)];
