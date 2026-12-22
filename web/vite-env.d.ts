/// <reference types="vite/client" />

/** ISO build time, injected by vite.config.ts `define`. */
declare const __BUILD_DATE__: string;

interface ImportMetaEnv {
  readonly REACT_APP_PORT: string;
  readonly REACT_APP_SERVER_PORT: string;
  readonly REACT_APP_ENV: "local" | "development" | "production";
  readonly REACT_APP_DEV_API_URL: string;
  readonly REACT_APP_PROD_API_URL: string;
  readonly REACT_APP_GOOGLE_ANALYTICS_ID: string;
  readonly REACT_APP_PREVIEW_SECRET: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
