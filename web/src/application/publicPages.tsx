import { type ComponentType, lazy } from "react";

import { parseLocalizedPathname } from "@yasserzakywafaa/client-core/web/i18n";

import { routes } from "./routes";

type Module = { default: ComponentType };

/** A page in a file of its own, that can be loaded before the first render (see `preloadPublicPage`). */
const page = (load: () => Promise<Module>) => {
  let Loaded: ComponentType | undefined;
  const Lazy = lazy(load);
  const Page = () => (Loaded ? <Loaded /> : <Lazy />);
  return Object.assign(Page, {
    preload: async () => {
      Loaded = (await load()).default;
    },
  });
};

export const FeaturesPage = page(() => import("../Pages/Features/FeaturesPage"));
export const PricingPage = page(() => import("../Pages/Pricing/Pricing"));
export const HowItWorksPage = page(() => import("../Pages/HowItWorks/HowItWorks"));
export const ContactPage = page(() => import("../Pages/Contact/Contact"));
export const BlogIndexPage = page(() => import("../Pages/Blog").then((blog) => ({ default: blog.BlogIndexPage })));
export const BlogPostPage = page(() => import("../Pages/Blog").then((blog) => ({ default: blog.BlogPostPage })));
export const BrandPage = page(() => import("../Pages/Brand/Brand"));
export const PrivacyPolicyPage = page(() => import("../Pages/PrivacyPolicy/PrivacyPolicy"));
export const TermsAndConditionsPage = page(() => import("../Pages/TermsAndConditions/TermsAndConditions"));

const PAGES: Record<string, { preload: () => Promise<void> }> = {
  [routes.features]: FeaturesPage,
  [routes.pricing]: PricingPage,
  [routes.howItWorks]: HowItWorksPage,
  [routes.contact]: ContactPage,
  [routes.blog]: BlogIndexPage,
  [routes.brand]: BrandPage,
  [routes.privacyPolicy]: PrivacyPolicyPage,
  [routes.termsAndConditions]: TermsAndConditionsPage,
};

/**
 * Loads the script of the public page at a path. Done before hydration: otherwise React replaces the page the server
 * sent with the loader until the script is there, which slow devices show as a blank page. Never rejects.
 */
export const preloadPublicPage = async (pathname: string): Promise<void> => {
  const segment = parseLocalizedPathname(pathname)?.segment ?? "";
  const found = PAGES[segment] ?? (segment.startsWith(`${routes.blog}/`) ? BlogPostPage : undefined);
  await found?.preload().catch(() => undefined);
};
