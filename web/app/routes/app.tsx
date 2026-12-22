// The pages are lazy chunks inside <App />, so <Links /> doesn't see their
// styles. Import the prerendered pages' styles here so they ship in the HTML
// and the first paint is styled (no shift when the chunk loads).
import "src/Pages/Features/FeaturesPage.scss";
import "src/Pages/NotFound/NotFound.scss";

import { useLocation } from "react-router";
import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

import App from "src/application/App";
import LoaderSpinner from "src/components/shared/Loader/LoaderSpinner";
import { LoaderVariantEnum } from "src/shared/types/types";
import { isPrerenderedPath } from "src/application/routes";

/**
 * Every page: the app's own routes decide what renders. The app shell
 * (login, onboarding, dashboard) depends on the visitor's session and data
 * fetched in the browser, so the server and the first client render show the
 * loader, as the SPA did, and the app renders once hydrated.
 */
export default function AppRoute() {
  const { pathname } = useLocation();
  const hydrated = useHydrated();
  if (!hydrated && !isPrerenderedPath(pathname)) {
    return <LoaderSpinner variant={LoaderVariantEnum.Dots} />;
  }
  return <App />;
}
