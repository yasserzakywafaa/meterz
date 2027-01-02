import i18n from "i18next";
import axios from "src/application/shared/axiosConfig";

/** File names and numbers in a sentence of another direction keep their own. */
const isolated = (params: Record<string, string | number> = {}) =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? `\u2068${v}\u2069` : v]));

export const errorText = (code: string, params?: Record<string, string | number>): string =>
  i18n.t(`dashboard:bulkUpload.errors.${code}`, { ...isolated(params), interpolation: { escapeValue: false } });

/** The sentence for what the server refused, or for `fallback` when it gave no reason that has one. */
export const refusalText = ({ code, params }: { code?: string; params?: Record<string, string | number> }, fallback: string): string =>
  code && code !== "failed" && i18n.exists(`dashboard:bulkUpload.errors.${code}`) ? errorText(code, params) : errorText(fallback);

/** What went wrong, in the reader's language. The server sends a code for what it refuses; anything else gets `fallback`. */
export const takeoffError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    if (!error.response) return errorText("offline");
    return refusalText(error.response.data ?? {}, error.response.status === 413 ? "tooLarge" : fallback);
  }
  return errorText(fallback);
};
