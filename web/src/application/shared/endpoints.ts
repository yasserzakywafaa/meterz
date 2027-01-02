import APP_CONSTANTS from "./app_constants";

const getPublicURL = (): string | undefined => {
  const {
    IS_LOCAL,
    IS_DEV,
    IS_PROD,
    DEV_SERVER_PORT,
    DEV_API_URL,
    PROD_API_URL,
  } = APP_CONSTANTS;

  if (!IS_LOCAL && IS_DEV && !IS_PROD) return DEV_API_URL; // DEV env
  if (!IS_LOCAL && !IS_DEV && IS_PROD) return PROD_API_URL; // PROD env

  return `http://localhost:${DEV_SERVER_PORT || "16002"}`; // LOCAL env
};

const publicApiUrl = getPublicURL();

/** Origin of the API (local, dev or prod). */
export const PUBLIC_API_URL = publicApiUrl ?? "";

const END_POINTS = {
  SCHEDULE: {
    TEST_SCHEDULE: `${publicApiUrl}api/v1/test-schedule`,
    GET_ALL_SCHEDULED_PROJECTS: `${publicApiUrl}/api/v1/scheduled-projects`,
  },
  CONTACT: {
    SUPPORT: `${publicApiUrl}/api/v1/contact-support`,
  },
  AUTH: {
    USER_INFO: `${publicApiUrl}/api/v1/auth/user-info`,
    UPDATE_USER_INFO: `${publicApiUrl}/api/v1/auth/update-user-info`,
    REFRESH_TOKEN: `${publicApiUrl}/api/v1/auth/refresh-token`,
    LOGOUT: `${publicApiUrl}/api/v1/auth/logout`,
    // OAuth
    GOOGLE: `${publicApiUrl}/api/v1/auth/google`,
    LINKEDIN: `${publicApiUrl}/api/v1/auth/linkedin`,
    PHONE_REGISTER_SEND_OTP: `${publicApiUrl}/api/v1/auth/phone/register/send-otp`,
    PHONE_REGISTER_VERIFY_OTP: `${publicApiUrl}/api/v1/auth/phone/register/verify-otp`,
    PHONE_LOGIN_SEND_OTP: `${publicApiUrl}/api/v1/auth/phone/login/send-otp`,
    PHONE_LOGIN_VERIFY_OTP: `${publicApiUrl}/api/v1/auth/phone/login/verify-otp`,
    DELETE_ACCOUNT: `${publicApiUrl}/api/v1/auth/delete-account`,
  },
  PAYMENTS: {
    CONFIG: `${publicApiUrl}/api/v1/payments/config`,
    WEBHOOK: `${publicApiUrl}/api/v1/payments/webhook`,
    GET_PRICES_LIST: `${publicApiUrl}/api/v1/payments/prices-list`,
    GET_PRODUCTS_LIST_WITH_PRICES: `${publicApiUrl}/api/v1/payments/products-list-with-prices`,
    CREATE_CHECKOUT_SESSION: `${publicApiUrl}/api/v1/payments/create-checkout-session`,
    GET_CHECKOUT_SESSION_DATA: `${publicApiUrl}/api/v1/payments/checkout-session-data`,
    GET_SUBSCRIPTION_DETAILS: `${publicApiUrl}/api/v1/auth/get-subscription-details`,
    CANCEL_SUBSCRIPTION: `${publicApiUrl}/api/v1/payments/cancel-subscription`,
  },
  WORKSPACE: {
    CREATE: `${publicApiUrl}/api/v1/workspace/create`,
    GET: `${publicApiUrl}/api/v1/workspace`,
    UPDATE: `${publicApiUrl}/api/v1/workspace`,
    JOIN: `${publicApiUrl}/api/v1/workspace/join`,
    GET_MEMBERS: `${publicApiUrl}/api/v1/workspace/members`,
    REMOVE_MEMBER: (memberId: string) =>
      `${publicApiUrl}/api/v1/workspace/members/${memberId}`,
    REGENERATE_JOIN_CODE: `${publicApiUrl}/api/v1/workspace/regenerate-join-code`,
    LOGO: `${publicApiUrl}/api/v1/workspace/logo`,
    KNOWLEDGE_BASE: {
      UPLOAD: `${publicApiUrl}/api/v1/workspace/knowledge-base/upload`,
      LIST_DOCUMENTS: `${publicApiUrl}/api/v1/workspace/knowledge-base/documents`,
      GET_DOCUMENT: (docId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/documents/${docId}`,
      DELETE_DOCUMENT: (docId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/documents/${docId}`,
      UPDATE_DOCUMENT: (docId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/documents/${docId}`,
      PROCESS_DOCUMENT: (docId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/documents/${docId}/process`,
      LIST_ENTRIES: `${publicApiUrl}/api/v1/workspace/knowledge-base/entries`,
      SUGGEST_RESOURCES: (projectId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/suggest/resources/${projectId}`,
      SUGGEST_RATES: (projectId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/suggest/rates/${projectId}`,
      SUGGEST_SETTINGS: `${publicApiUrl}/api/v1/workspace/knowledge-base/suggest/settings`,
      LEARN_FROM_PROJECT: (projectId: string) =>
        `${publicApiUrl}/api/v1/workspace/knowledge-base/learn/${projectId}`,
    },
  },
  /** Public takeoff of the /demo page (no login); same shape as DASHBOARD.QTO. */
  DEMO: {
    QTO: {
      BULK_UPLOAD: `${publicApiUrl}/api/v1/demo/qto/bulk-upload`,
      PROCESS_ZIP: `${publicApiUrl}/api/v1/demo/qto/process-zip`,
      COMPARE_BOQ: `${publicApiUrl}/api/v1/demo/qto/compare-boq`,
      PDF_TAKEOFF: `${publicApiUrl}/api/v1/demo/qto/pdf-takeoff`,
      PDF_TAKEOFF_RECOMPUTE: `${publicApiUrl}/api/v1/demo/qto/pdf-takeoff/recompute`,
      WORKBOOK: `${publicApiUrl}/api/v1/demo/qto/workbook`,
      BOQ_PDF: `${publicApiUrl}/api/v1/demo/qto/boq-pdf`,
      PRICE_BOQ: `${publicApiUrl}/api/v1/demo/qto/price-boq`,
      STEEL_RULES_VERSION: `${publicApiUrl}/api/v1/demo/qto/steel-rules-version`,
      JOB: (jobId: string) => `${publicApiUrl}/api/v1/demo/qto/jobs/${encodeURIComponent(jobId)}`,
      JOB_RESULT: (jobId: string) => `${publicApiUrl}/api/v1/demo/qto/jobs/${encodeURIComponent(jobId)}/result`,
      /** `place`: 1 for the first uploaded file */
      JOB_FILE: (jobId: string, place: number) => `${publicApiUrl}/api/v1/demo/qto/jobs/${encodeURIComponent(jobId)}/files/${place}`,
    },
    /** The demo page was opened: a count for the day, nothing about the visitor. */
    VISITS: `${publicApiUrl}/api/v1/demo/visits`,
    /** Sample drawings with a takeoff made in advance. */
    SAMPLES: `${publicApiUrl}/api/v1/demo/samples`,
    SAMPLE_LICENCE: `${publicApiUrl}/api/v1/demo/samples/licence`,
    SAMPLE_RESULT: (id: string) => `${publicApiUrl}/api/v1/demo/samples/${id}/result`,
    /** `place`: 1 for the first file of the sample */
    SAMPLE_FILE: (id: string, place: number) => `${publicApiUrl}/api/v1/demo/samples/${id}/files/${place}`,
    /** Links of a visitor without an account. */
    LINKS: `${publicApiUrl}/api/v1/demo/links`,
    LINK: (shareId: string) => `${publicApiUrl}/api/v1/demo/links/${encodeURIComponent(shareId)}`,
  },
  /** A takeoff behind a link: public, the id in the link is the key. */
  SHARE: {
    READ: (shareId: string) => `${publicApiUrl}/api/v1/share/${encodeURIComponent(shareId)}`,
    VIEWS: (shareId: string) => `${publicApiUrl}/api/v1/share/${encodeURIComponent(shareId)}/views`,
    ANSWERS: (shareId: string) => `${publicApiUrl}/api/v1/share/${encodeURIComponent(shareId)}/answers`,
    PDF: (shareId: string) => `${publicApiUrl}/api/v1/share/${encodeURIComponent(shareId)}/boq.pdf`,
    EXCEL: (shareId: string) => `${publicApiUrl}/api/v1/share/${encodeURIComponent(shareId)}/boq.xlsx`,
  },
  DASHBOARD: {
    OVERVIEW: {
      GET_USERS_COUNT: `${publicApiUrl}/api/v1/dashboard/overview/users-count`,
      GET_PROJECTS_COUNT: `${publicApiUrl}/api/v1/dashboard/overview/projects-count`,
      GET_WORKSPACE_MEMBERS_COUNT: `${publicApiUrl}/api/v1/dashboard/overview/workspace-members-count`,
    },
    ADMIN: {
      USERS: {
        GET_ALL_USERS: `${publicApiUrl}/api/v1/dashboard/admin/users`,
        BLOCK_USER: (userId: string) =>
          `${publicApiUrl}/api/v1/dashboard/users/block/${userId}`,
        UNBLOCK_USER: (userId: string) =>
          `${publicApiUrl}/api/v1/dashboard/users/unblock/${userId}`,
      },
      PROJECTS: {
        GET_ALL_PROJECTS: `${publicApiUrl}/api/v1/dashboard/admin/projects`,
      },
      WORKSPACES: `${publicApiUrl}/api/v1/dashboard/admin/workspaces`,
      DEMOS: {
        SUMMARY: `${publicApiUrl}/api/v1/dashboard/admin/demos/summary`,
        RUNS: `${publicApiUrl}/api/v1/dashboard/admin/demos/runs`,
        RUN: (runId: string) => `${publicApiUrl}/api/v1/dashboard/admin/demos/runs/${encodeURIComponent(runId)}`,
        RESULT: (runId: string) => `${publicApiUrl}/api/v1/dashboard/admin/demos/runs/${encodeURIComponent(runId)}/result`,
        LINKS: `${publicApiUrl}/api/v1/dashboard/admin/demos/links`,
      },
    },
    USERS: {
      GET_ALL_USERS: `${publicApiUrl}/api/v1/dashboard/users`,
      GET_USER_BY_ID: (userId: string) =>
        `${publicApiUrl}/api/v1/dashboard/users/${userId}`,
      GET_USER_PROJECTS_COUNT: (userId: string) =>
        `${publicApiUrl}/api/v1/dashboard/users/${userId}/projects/count`,
      UPDATE_USER_INFO: (userId: string) =>
        `${publicApiUrl}/api/v1/dashboard/users/${userId}/info`,
      DELETE_USER: (userId: string) =>
        `${publicApiUrl}/api/v1/dashboard/users/delete/${userId}`,
    },
    PROJECTS: {
      CREATE_PROJECT: `${publicApiUrl}/api/v1/dashboard/projects/create`,
      GET_PROJECT_BY_ID: `${publicApiUrl}/api/v1/dashboard/projects/get-project-by-id`,
      SHARE_WITH_WORKSPACE: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/share-with-workspace`,
      UPDATE_PROJECT: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/update/${projectId}`,
      GET_USER_PROJECTS: `${publicApiUrl}/api/v1/dashboard/projects/get-user-projects`,
      DELETE_PROJECT: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/delete/${projectId}`,
      TAKEOFFS: (projectId: string) => `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/takeoffs`,
      SAVE_PROJECT_BOQ: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq`,
      SUGGEST_BOQ_DESCRIPTIONS: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/suggest-descriptions`,
      RUN_BOQ_PRICING: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/price`,
      FINANCIAL_SUMMARY: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/financial-summary`,
      VALUE_ENGINEERING: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/value-engineering`,
      EXPORT_BOQ_XLSX: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/export/xlsx`,
      EXPORT_BOQ_PDF: (projectId: string) =>
        `${publicApiUrl}/api/v1/dashboard/projects/${projectId}/boq/export/pdf`,
    },
    QTO: {
      BULK_UPLOAD: `${publicApiUrl}/api/v1/qto/bulk-upload`,
      PROCESS_ZIP: `${publicApiUrl}/api/v1/qto/process-zip`,
      COMPARE_BOQ: `${publicApiUrl}/api/v1/qto/compare-boq`,
      PDF_TAKEOFF: `${publicApiUrl}/api/v1/qto/pdf-takeoff`,
      PDF_TAKEOFF_RECOMPUTE: `${publicApiUrl}/api/v1/qto/pdf-takeoff/recompute`,
      WORKBOOK: `${publicApiUrl}/api/v1/qto/workbook`,
      BOQ_PDF: `${publicApiUrl}/api/v1/qto/boq-pdf`,
      PRICE_BOQ: `${publicApiUrl}/api/v1/qto/price-boq`,
      STEEL_RULES_VERSION: `${publicApiUrl}/api/v1/qto/steel-rules-version`,
      SHARES: `${publicApiUrl}/api/v1/qto/shares`,
      SHARE: (shareId: string) => `${publicApiUrl}/api/v1/qto/shares/${encodeURIComponent(shareId)}`,
      JOB: (jobId: string) => `${publicApiUrl}/api/v1/qto/jobs/${encodeURIComponent(jobId)}`,
      JOB_RESULT: (jobId: string) => `${publicApiUrl}/api/v1/qto/jobs/${encodeURIComponent(jobId)}/result`,
      JOB_FILE: (jobId: string, place: number) => `${publicApiUrl}/api/v1/qto/jobs/${encodeURIComponent(jobId)}/files/${place}`,
    },
    STEEL_RULEBOOK: {
      GET: `${publicApiUrl}/api/v1/dashboard/steel-rulebook`,
      UPDATE_RULE: (ruleId: string) => `${publicApiUrl}/api/v1/dashboard/admin/steel-rulebook/rules/${encodeURIComponent(ruleId)}`,
    },
    MARKET_PRICES: {
      LIST: `${publicApiUrl}/api/v1/market-prices`,
      HISTORY: `${publicApiUrl}/api/v1/market-prices/history`,
      REFRESH: `${publicApiUrl}/api/v1/market-prices/refresh`,
    },
  },
};

export default END_POINTS;
