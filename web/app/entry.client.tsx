import "src/application/shared/axiosConfig"; // Axios interceptors
import "src/i18n/init";

import { startTransition } from "react";
import { CacheProvider } from "@emotion/react";
import { HydratedRouter } from "react-router/dom";
import createCache from "@emotion/cache";
import { hydrateRoot } from "react-dom/client";
import { isPrerenderedPath } from "src/application/routes";
import { preloadPublicPage } from "src/application/publicPages";
import { setLanguageOfPrerenderedPage } from "src/i18n/prerenderLanguage";

// Hydrate in the language the page was prerendered in. Not at "/": that is
// the SPA fallback, and LocaleRedirect sends visitors to their detected locale.
const { pathname } = window.location;
if (pathname !== "/" && isPrerenderedPath(pathname)) {
  setLanguageOfPrerenderedPage(pathname);
}

// Emotion adopts the server-rendered <style> tags (key "css").
const cache = createCache({ key: "css", prepend: true, speedy: true });

const hydrate = () =>
  startTransition(() => {
    hydrateRoot(
      document,
      <CacheProvider value={cache}>
        <HydratedRouter />
      </CacheProvider>,
    );
  });

if (isPrerenderedPath(pathname)) void preloadPublicPage(pathname).then(hydrate);
else hydrate();
