import i18n from "i18next";
import axios from "src/application/shared/axiosConfig";

/** File names and numbers in a sentence of another direction keep their own. */
const isolated = (params: Record<string, string | number> = {}) =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? `\u2068${v}\u2069` : v]));

export const errorText = (code: string, params?: Record<string, string | number>): string =>
  i18n.t(`dashboard:bulkUpload.errors.${code}`, { ...isolated(params), interpolation: { escapeValue: false } });

/** What went wrong, in the reader's language. The server sends a code for what it refuses; anything else gets `fallback`. */
export const takeoffError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    if (!error.response) return errorText("offline");
    const { code, params } = (error.response.data ?? {}) as { code?: string; params?: Record<string, string | number> };
    if (code && code !== "failed" && i18n.exists(`dashboard:bulkUpload.errors.${code}`)) return errorText(code, params);
    if (error.response.status === 413) return errorText("tooLarge");
  }
  return errorText(fallback);
};
