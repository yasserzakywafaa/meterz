import { routes } from "src/application/routes";
import { PagesMatch } from "./ApplicationBar";

/** The header's page links, in order. `id` is also the nav_click section handled in ApplicationBar. */
export const NAV_ITEMS: {
  id: string;
  label: string;
  /** A public page (localized), or an app path as it is. */
  segment?: string;
  path?: string;
  match: keyof PagesMatch;
}[] = [
  { id: "how-it-works", label: "nav.howItWorks", segment: routes.howItWorks, match: "isHowItWorksPage" },
  { id: "demo", label: "nav.demo", path: routes.demo, match: "isDemoPage" },
  { id: "blog", label: "nav.blog", segment: routes.blog, match: "isBlogPage" },
];
