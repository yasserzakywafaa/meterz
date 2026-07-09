import APP_CONSTANTS from "src/application/shared/app_constants";
import { isPrerendering } from "src/shared/utils/prerender";

export interface Ga4PageViewParams {
  page_path: string;
  page_title: string;
  page_location: string;
}

export type AnalyticsEventName =
  | "subscribe_click"
  | "sign_up"
  | "login"
  | "nav_click"
  | "cta_click"
  | "pricing_modal_open"
  | "contact_submit"
  | "create_project"
  | "qto_upload"
  | "boq_fill_rates"
  | "boq_export"
  | "boq_suggest_descriptions"
  | "kb_document_upload"
  | "kb_learn_from_project"
  | "scroll_depth";

export type AnalyticsEventParams = Record<
  string,
  string | number | boolean | undefined
>;

type GtagParams = Record<string, string | number | boolean | undefined>;
type GtagCommand = "js" | "config" | "event";

declare global {
  interface Window {
    gtag?: (
      command: GtagCommand,
      targetOrEventName: string | Date,
      params?: GtagParams,
    ) => void;
  }
}

const hasCookieConsent = (): boolean =>
  localStorage.getItem(APP_CONSTANTS.LOCAL_STORAGE.COOKIE_CONSENT) === "accepted";

export const isGa4Enabled = (): boolean =>
  APP_CONSTANTS.IS_PROD &&
  Boolean(APP_CONSTANTS.GOOGLE_ANALYTICS_ID) &&
  hasCookieConsent() &&
  !isPrerendering();

export const trackGa4PageView = (params: Ga4PageViewParams): void => {
  if (!isGa4Enabled() || typeof window.gtag !== "function") return;
  window.gtag("event", "page_view", { ...params });
};

export const trackGa4Event = (
  eventName: string,
  params: GtagParams = {},
): void => {
  if (!isGa4Enabled() || typeof window.gtag !== "function") return;
  window.gtag("event", eventName, params);
};

export const trackEvent = (
  event: AnalyticsEventName,
  params: AnalyticsEventParams = {},
): void => {
  trackGa4Event(event, params);
};
