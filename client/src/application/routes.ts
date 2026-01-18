import APP_CONSTANTS from "./shared/app_constants";

export const externalLinks = {
  docs: APP_CONSTANTS.APP_DOCS_LINK,
};

export const routes = {
  features: `/`,
  pricing: `/pricing`,
  howItWorks: `/how-it-works`,

  contact: `/contact`,
  privacyPolicy: `/privacy-policy`,
  termsAndConditions: `/terms-and-conditions`,
  logout: `/logout`,
  unauthorized: `/unauthorized`,
  notfound: `/notfound`,
  // Documentation
  documentation: {
    base: `${externalLinks.docs}`,
  },
  // Dashboard (Admin)
  dashboard: {
    base: "/dashboard",
    users: {
      base: "/dashboard/users",
      userById: (userId: string) => `/dashboard/users/${userId}`,
      userProjects: (userId: string) => `/dashboard/users/${userId}/projects`,
    },
    projects: {
      base: "/dashboard/projects",
      create: "/dashboard/projects/create",
      project: (slug: string) => `/project/${slug}`,
      projectsByUserId: (userId: string) =>
        `/dashboard/users/${userId}/projects/`,
    },
    billing: {
      base: "/dashboard/billing",
      paymentStatus: (sessionId: string) =>
        `/dashboard/billing/payment-status/${sessionId}`,
    },
  },
};
