import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation } from "react-router";
import { Suspense, type ReactNode } from "react";

import { documentLanguageForPath } from "src/i18n/languageForPath";
import { isPrerenderedPath } from "src/application/routes";
import { useTranslation } from "react-i18next";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { CssBaseline, ThemeProvider } from "@mui/material";
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import { createAppTheme } from "src/application/shared/themes";
import APP_CONSTANTS from "src/application/shared/app_constants";
import { DEFAULT_THEME_PREFERENCE } from "src/application/store/state";
import { ErrorFallback } from "src/components/shared/ErrorBoundary";

/**
 * The document. Head tags beyond charset/viewport (SEO, icons, fonts,
 * service worker) are added as HTML by app/entry.server.tsx, and i18n keeps
 * <html lang/dir> in step in the browser.
 */
export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  // Prerendered pages take the language of their path; other routes (and "/",
  // which LocaleRedirect leaves) keep the visitor's active language.
  const { lang, dir } =
    pathname !== "/" && isPrerenderedPath(pathname)
      ? documentLanguageForPath(pathname)
      : { lang: i18n.language, dir: i18n.dir() };
  return (
    // InitColorSchemeScript sets the light/dark class before first paint.
    <html lang={lang} dir={dir} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body suppressHydrationWarning>
        <InitColorSchemeScript
          attribute="class"
          defaultMode={DEFAULT_THEME_PREFERENCE}
          modeStorageKey={APP_CONSTANTS.DESIGN.LOCAL_STORAGE_APP_THEME}
        />
        {/* #root keeps the app styles (App.scss, default.scss) that index.html's
            mount point had. */}
        <div id="root">
          <Suspense>{children}</Suspense>
        </div>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function Root() {
  return <Outlet />;
}

/** The SPA fallback (app routes that are not prerendered) shows the loader. */
export function HydrateFallback() {
  return <LoaderSpinner />;
}

/** Last safety net: anything the page boundaries miss still gets a branded page. */
export function ErrorBoundary() {
  return (
    <ThemeProvider
      theme={createAppTheme()}
      defaultMode={DEFAULT_THEME_PREFERENCE}
      modeStorageKey={APP_CONSTANTS.DESIGN.LOCAL_STORAGE_APP_THEME}
    >
      <CssBaseline />
      <ErrorFallback />
    </ThemeProvider>
  );
}
