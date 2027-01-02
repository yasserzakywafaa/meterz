import {
  getPrerenderPaths,
  parseLocalizedPathname,
} from "@yasserzakywafaa/client-core/web/i18n";

/** Docs base URLs (no import.meta.env — safe for vite config Node load). */
const DOCS_BASE_PROD = "https://docs.meterz.swisslii.com";
const DOCS_BASE_DEV = "https://docs-dev.meterz.swisslii.com";

export const externalLinks = {
  docs: DOCS_BASE_PROD,
  docsDev: DOCS_BASE_DEV,
  swisslii: "https://www.swisslii.com",
};

/**
 * Public marketing pages as URL segments (no locale, no leading slash).
 * Build navigable paths with localizedPath()/useLocalizedPath().
 */
const publicPages = {
  features: "",
  pricing: "pricing",
  howItWorks: "how-it-works",
  contact: "contact",
  blog: "blog",
  brand: "brand",
  privacyPolicy: "privacy-policy",
  termsAndConditions: "terms-and-conditions",
} as const;

export type PublicPageSegment = (typeof publicPages)[keyof typeof publicPages];

export const routes = {
  /** Root path redirects to the active locale via LocaleRedirect. */
  root: "/",
  ...publicPages,
  /** One blog post (a segment, like the public pages): localizedPath(routes.blogPost(slug)). */
  blogPost: (slug: string) => `blog/${slug}`,
  /** Public takeoff without login (one URL for all languages). */
  demo: "/demo",
  /** A takeoff behind a link. The id is a key: the path is kept out of the statistics (`isPrivatePath`). */
  share: (shareId: string) => `/share/${shareId}`,
  unauthorized: `/unauthorized`,
  notfound: `/notfound`,
  auth: {
    login: "/login",
    register: "/register",
    logout: `/logout`,
  },
  documentation: {
    base: externalLinks.docs,
  },
  onboarding: {
    workspace: "/onboarding/workspace",
  },
  dashboard: {
    base: "/dashboard",
    howItWorks: "/dashboard/how-it-works",
    workspace: "/dashboard/workspace",
    marketPrices: "/dashboard/market-prices",
    steelRules: "/dashboard/steel-rules",
    user: {
      base: "/dashboard/users",
      profile: "/dashboard/users/profile",
      userById: (userId: string) => `/dashboard/users/${userId}`,
    },
    profile: "/dashboard/profile",
    projects: {
      base: "/dashboard/projects",
      create: "/dashboard/projects/create",
      projectById: (projectId: string) => `/dashboard/projects/${projectId}`,
      projectsByUserId: (userId: string) =>
        `/dashboard/users/${userId}/projects/`,
    },
    billing: {
      base: "/dashboard/billing",
      paymentStatus: (sessionId: string) =>
        `/dashboard/billing/payment-status/${sessionId}`,
    },
    admin: {
      base: "/dashboard/admin",
      overview: "/dashboard/admin/admin/overview",
      users: {
        base: "/dashboard/admin/users",
        userById: (userId: string) => `/dashboard/admin/users/${userId}`,
        userProjects: (userId: string) =>
          `/dashboard/admin/users/${userId}/projects`,
      },
      projects: {
        base: "/dashboard/admin/projects",
        create: "/dashboard/admin/projects/create",
        project: (slug: string) => `/project/${slug}`,
        projectsByUserId: (userId: string) =>
          `/dashboard/admin/users/${userId}/projects/`,
      },
    },
  },
};

export const ALL_PUBLIC_SEGMENTS: PublicPageSegment[] =
  Object.values(publicPages);

export const INDEXABLE_SEGMENTS: PublicPageSegment[] = [
  routes.features,
  routes.pricing,
  routes.howItWorks,
  routes.contact,
  routes.blog,
  routes.brand,
];

export const prerenderPaths: string[] = getPrerenderPaths(ALL_PUBLIC_SEGMENTS);
export const sitemapPaths: string[] = getPrerenderPaths(INDEXABLE_SEGMENTS);

/**
 * Paths with prerendered HTML: "/" and every locale page. Everything else
 * (login, onboarding, dashboard) is the app shell, rendered in the browser.
 */
export const isPrerenderedPath = (pathname: string): boolean => {
  const path = pathname.replace(/\/+$/, "") || routes.root;
  return path === routes.root || parseLocalizedPathname(path).locale !== null;
};

/** Pages whose address is a key to what they show: never sent to Google Analytics. */
export const isPrivatePath = (pathname: string): boolean => pathname.startsWith(routes.share(""));
