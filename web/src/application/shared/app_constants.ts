const APP_CONSTANTS = {
  DESIGN: {
    LOCAL_STORAGE_APP_THEME: "appTheme",
  },
  // Variables
  DEV_CLIENT_PORT: import.meta.env.REACT_APP_PORT,
  DEV_SERVER_PORT: import.meta.env.REACT_APP_SERVER_PORT,
  DEV_API_URL: import.meta.env.REACT_APP_DEV_API_URL,
  PROD_API_URL: import.meta.env.REACT_APP_PROD_API_URL,

  // Environment
  IS_LOCAL: import.meta.env.REACT_APP_ENV === "local",
  IS_DEV: import.meta.env.REACT_APP_ENV === "development",
  IS_PROD: import.meta.env.REACT_APP_ENV === "production",

  // Tracking
  GOOGLE_ANALYTICS_ID: import.meta.env.REACT_APP_GOOGLE_ANALYTICS_ID,

  // Others
  LOCAL_STORAGE: {
    SW_RELOAD_ONCE: "SW_RELOAD_ONCE",
    TOKEN: "token",
    USER: "user",
    AUTHENTICATED: "isAuthenticated",
    COOKIE_CONSENT: "cookieConsent",
  },
  /**
   * The steel rules page is for admins. To open it to every signed-in user (to read, never to
   * change), set this to true and STEEL_RULES_ACCESS=users on the server, which has the last word.
   */
  STEEL_RULES_FOR_USERS: false,
  MAX_APP_LIMIT_FREE: 4,
  MAX_APP_LIMIT_LITE: 20,
  MAX_APP_LIMIT_BASIC: 50,
  MAX_APP_LIMIT_ESSENTIAL: 100,
  MAX_APP_LIMIT_PREMIUM: 500,
  // App Main URL
  APP_URL:
    import.meta.env.REACT_APP_ENV === "local" ||
    import.meta.env.REACT_APP_ENV === "development"
      ? "https://dev.meterz.swisslii.com"
      : "https://meterz.swisslii.com",

  // Docs URL
  APP_DOCS_LINK:
    import.meta.env.REACT_APP_ENV === "local" ||
    import.meta.env.REACT_APP_ENV === "development"
      ? "https://docs-dev.meterz.swisslii.com"
      : "https://docs.meterz.swisslii.com",
};

export default APP_CONSTANTS;
