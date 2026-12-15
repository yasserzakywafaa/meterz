import { createGa4Tracker, isPrerendering } from "@yasserzakywafaa/client-core/web";
import APP_CONSTANTS from "src/application/shared/app_constants";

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

const hasCookieConsent = (): boolean =>
  localStorage.getItem(APP_CONSTANTS.LOCAL_STORAGE.COOKIE_CONSENT) === "accepted";

const ga4Tracker = createGa4Tracker({
  isEnabled: () =>
    APP_CONSTANTS.IS_PROD &&
    Boolean(APP_CONSTANTS.GOOGLE_ANALYTICS_ID) &&
    hasCookieConsent() &&
    !isPrerendering(),
});

export const isGa4Enabled = (): boolean =>
  APP_CONSTANTS.IS_PROD &&
  Boolean(APP_CONSTANTS.GOOGLE_ANALYTICS_ID) &&
  hasCookieConsent() &&
  !isPrerendering();

export const trackGa4PageView = ga4Tracker.trackGa4PageView;

/**
 * GA4 reads event parameters named source, medium or campaign as the session's
 * traffic source, so an event like { source: "contact_form" } showed up in GA as a
 * referrer. Send them under event_* names instead.
 */
const RESERVED_PARAMS: Record<string, string> = {
  source: "event_source",
  medium: "event_medium",
  campaign: "event_campaign",
};

const withoutReservedParams = (params: AnalyticsEventParams): AnalyticsEventParams =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [RESERVED_PARAMS[key] ?? key, value]),
  );

export const trackGa4Event = (
  eventName: string,
  params: AnalyticsEventParams = {},
): void => ga4Tracker.trackGa4Event(eventName, withoutReservedParams(params));

export const trackEvent = (
  event: AnalyticsEventName,
  params: AnalyticsEventParams = {},
): void => {
  trackGa4Event(event, params);
};
