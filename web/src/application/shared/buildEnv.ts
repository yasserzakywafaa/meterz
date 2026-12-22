/**
 * Build-time settings shared by vite.config.ts and the server entry
 * (import.meta.env). Node-safe: no browser globals.
 */
type BuildEnv = Record<string, string | undefined>;

/** Same resolution as APP_CONSTANTS.APP_URL, without the trailing slash. */
export const resolveAppUrl = (env: BuildEnv): string =>
  env.REACT_APP_ENV === "local" || env.REACT_APP_ENV === "development"
    ? "https://dev.meterz.swisslii.com"
    : "https://meterz.swisslii.com";

/**
 * API the server reads published blog posts from. None for local builds
 * unless REACT_APP_BLOG_BUILD_API_URL is set.
 */
export const resolveBlogBuildApi = (env: BuildEnv): string =>
  env.REACT_APP_BLOG_BUILD_API_URL ||
  (env.REACT_APP_ENV === "production"
    ? env.REACT_APP_PROD_API_URL || "https://api-meterz.swisslii.com"
    : env.REACT_APP_ENV === "development"
      ? env.REACT_APP_DEV_API_URL || ""
      : "");
