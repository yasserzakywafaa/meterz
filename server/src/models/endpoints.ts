const END_POINTS = {
  TESTING: {
    HELLO: "/api/v1/hello",
  },
  SCHEDULE: {
    TEST_SCHEDULE: "api/v1/test-schedule",
    GET_ALL_SCHEDULED_PROJECTS: "/api/v1/scheduled-projects",
  },
  CONTACT: {
    SUPPORT: "/api/v1/contact-support",
  },
  AUTH: {
    USER_INFO: `/api/v1/auth/user-info`,
    UPDATE_USER_INFO: `/api/v1/auth/update-user-info`,
    LOGOUT: `/api/v1/auth/logout`,
    // OAuth
    GOOGLE: `/api/v1/auth/google`,
    GOOGLE_CALLBACK: `/api/v1/auth/google/callback`,
    LINKEDIN: `/api/v1/auth/linkedin`,
    LINKEDIN_CALLBACK: `/api/v1/auth/linkedin/callback`,
    REFRESH_TOKEN: `/api/v1/auth/refresh-token`,
    PHONE_REGISTER_SEND_OTP: `/api/v1/auth/phone/register/send-otp`,
    PHONE_REGISTER_VERIFY_OTP: `/api/v1/auth/phone/register/verify-otp`,
    PHONE_LOGIN_SEND_OTP: `/api/v1/auth/phone/login/send-otp`,
    PHONE_LOGIN_VERIFY_OTP: `/api/v1/auth/phone/login/verify-otp`,
    DELETE_ACCOUNT: `/api/v1/auth/delete-account`,
  },
  PAYMENTS: {
    CONFIG: `/api/v1/payments/config`,
    WEBHOOK: `/api/v1/payments/webhook`,
    GET_PRICES_LIST: `/api/v1/payments/prices-list`,
    GET_PRODUCTS_LIST_WITH_PRICES: `/api/v1/payments/products-list-with-prices`,
    CREATE_CHECKOUT_SESSION: `/api/v1/payments/create-checkout-session`,
    GET_CHECKOUT_SESSION_DATA: `/api/v1/payments/checkout-session-data`,
    GET_SUBSCRIPTION_DETAILS: `/api/v1/auth/get-subscription-details`,
    CANCEL_SUBSCRIPTION: `/api/v1/payments/cancel-subscription`,
  },
  WEBHOOKS: {
    N8N: {
      NEW_PROJECT_ADDED:
        "https://n8n.yasserzaky.com/webhook/meterz-new-project-added",
    },
  },
  WORKSPACE: {
    CREATE: "/api/v1/workspace/create",
    GET: "/api/v1/workspace",
    UPDATE: "/api/v1/workspace",
    JOIN: "/api/v1/workspace/join",
    GET_MEMBERS: "/api/v1/workspace/members",
    REMOVE_MEMBER: (memberId: string) =>
      `/api/v1/workspace/members/${memberId}`,
    REGENERATE_JOIN_CODE: "/api/v1/workspace/regenerate-join-code",
    /** POST: the owner uploads it. GET: the picture, for members. */
    LOGO: "/api/v1/workspace/logo",
    KNOWLEDGE_BASE: {
      UPLOAD: "/api/v1/workspace/knowledge-base/upload",
      LIST_DOCUMENTS: "/api/v1/workspace/knowledge-base/documents",
      GET_DOCUMENT: (docId: string) =>
        `/api/v1/workspace/knowledge-base/documents/${docId}`,
      DELETE_DOCUMENT: (docId: string) =>
        `/api/v1/workspace/knowledge-base/documents/${docId}`,
      UPDATE_DOCUMENT: (docId: string) =>
        `/api/v1/workspace/knowledge-base/documents/${docId}`,
      PROCESS_DOCUMENT: (docId: string) =>
        `/api/v1/workspace/knowledge-base/documents/${docId}/process`,
      LIST_ENTRIES: "/api/v1/workspace/knowledge-base/entries",
      SUGGEST_RESOURCES: (projectId: string) =>
        `/api/v1/workspace/knowledge-base/suggest/resources/${projectId}`,
      SUGGEST_RATES: (projectId: string) =>
        `/api/v1/workspace/knowledge-base/suggest/rates/${projectId}`,
      SUGGEST_SETTINGS: "/api/v1/workspace/knowledge-base/suggest/settings",
      LEARN_FROM_PROJECT: (projectId: string) =>
        `/api/v1/workspace/knowledge-base/learn/${projectId}`,
    },
  },
  /** Public demo takeoff (/demo page): no login, no project, no workspace. */
  DEMO: {
    BULK_UPLOAD: "/api/v1/demo/qto/bulk-upload",
    PROCESS_ZIP: "/api/v1/demo/qto/process-zip",
    PDF_TAKEOFF: "/api/v1/demo/qto/pdf-takeoff",
    PDF_TAKEOFF_RECOMPUTE: "/api/v1/demo/qto/pdf-takeoff/recompute",
    WORKBOOK: "/api/v1/demo/qto/workbook",
    BOQ_PDF: "/api/v1/demo/qto/boq-pdf",
    PRICE_BOQ: "/api/v1/demo/qto/price-boq",
    /** Links of demo visitors: make one, stop one with its key. */
    LINKS: "/api/v1/demo/links",
    LINK: "/api/v1/demo/links/:shareId",
    /** The demo page was opened (a count per day). */
    VISITS: "/api/v1/demo/visits",
    /** Sample drawings with a takeoff made in advance: which there are, one result, one PDF. */
    SAMPLES: "/api/v1/demo/samples",
    SAMPLE_LICENCE: "/api/v1/demo/samples/licence",
    SAMPLE_RESULT: "/api/v1/demo/samples/:sampleId/result",
    SAMPLE_FILE: "/api/v1/demo/samples/:sampleId/files/:file",
    STEEL_RULES_VERSION: "/api/v1/demo/qto/steel-rules-version",
    COMPARE_BOQ: "/api/v1/demo/qto/compare-boq",
    JOB: "/api/v1/demo/qto/jobs/:jobId",
    JOB_RESULT: "/api/v1/demo/qto/jobs/:jobId/result",
    JOB_FILE: "/api/v1/demo/qto/jobs/:jobId/files/:file",
  },
  DASHBOARD: {
    OVERVIEW: {
      GET_USERS_COUNT: "/api/v1/dashboard/overview/users-count",
      GET_PROJECTS_COUNT: "/api/v1/dashboard/overview/projects-count",
      GET_WORKSPACE_MEMBERS_COUNT:
        "/api/v1/dashboard/overview/workspace-members-count",
    },
    ADMIN: {
      USERS: {
        GET_ALL_USERS: `/api/v1/dashboard/admin/users`,
        BLOCK_USER: (userId: string) =>
          `/api/v1/dashboard/users/block/${userId}`,
        UNBLOCK_USER: (userId: string) =>
          `/api/v1/dashboard/users/unblock/${userId}`,
      },
      PROJECTS: {
        GET_ALL_PROJECTS: `/api/v1/dashboard/admin/projects`,
      },
      WORKSPACES: "/api/v1/dashboard/admin/workspaces",
      /** Demo takeoffs, their links, and what the AI did in one of them. */
      DEMOS: {
        SUMMARY: "/api/v1/dashboard/admin/demos/summary",
        RUNS: "/api/v1/dashboard/admin/demos/runs",
        RUN: "/api/v1/dashboard/admin/demos/runs/:runId",
        /** The full result as the visitor saw it, with its drawings. */
        RESULT: "/api/v1/dashboard/admin/demos/runs/:runId/result",
        LINKS: "/api/v1/dashboard/admin/demos/links",
      },
    },
    USERS: {
      GET_ALL_USERS: `/api/v1/dashboard/users`,
      GET_USER_BY_ID: (userId: string) => `/api/v1/dashboard/users/${userId}`,
      GET_USER_PROJECTS_COUNT: (userId: string) =>
        `/api/v1/dashboard/users/${userId}/projects/count`,
      UPDATE_USER_INFO: (userId: string) =>
        `/api/v1/dashboard/users/${userId}/info`,
      DELETE_USER: (userId: string) =>
        `/api/v1/dashboard/users/delete/${userId}`,
    },
    // Projects
    PROJECTS: {
      CREATE_PROJECT: `/api/v1/dashboard/projects/create`,
      GET_USER_PROJECTS: `/api/v1/dashboard/projects/get-user-projects`,
      GET_PROJECT_BY_ID: `/api/v1/dashboard/projects/get-project-by-id`,
      SHARE_WITH_WORKSPACE: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/share-with-workspace`,
      UPDATE_PROJECT: (projectId: string) =>
        `/api/v1/dashboard/projects/update/${projectId}`,
      DELETE_PROJECT: (projectId: string) =>
        `/api/v1/dashboard/projects/delete/${projectId}`,
      SAVE_PROJECT_BOQ: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq`,
      /** The takeoffs the project page opens with. */
      TAKEOFFS: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/takeoffs`,
      SUGGEST_BOQ_DESCRIPTIONS: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/suggest-descriptions`,
      RUN_BOQ_PRICING: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/price`,
      FINANCIAL_SUMMARY: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/financial-summary`,
      VALUE_ENGINEERING: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/value-engineering`,
      EXPORT_BOQ_XLSX: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/export/xlsx`,
      EXPORT_BOQ_PDF: (projectId: string) =>
        `/api/v1/dashboard/projects/${projectId}/boq/export/pdf`,
    },
    /** The steel rules page: reading is behind STEEL_RULES_ACCESS, changing is for admins (apiGuards). */
    STEEL_RULEBOOK: {
      GET: "/api/v1/dashboard/steel-rulebook",
      UPDATE_RULE: (ruleId: string) => `/api/v1/dashboard/admin/steel-rulebook/rules/${ruleId}`,
    },
    MARKET_PRICES: {
      LIST: "/api/v1/market-prices",
      HISTORY: "/api/v1/market-prices/history",
      REFRESH: "/api/v1/market-prices/refresh",
    },
    QTO: {
      BULK_UPLOAD: "/api/v1/qto/bulk-upload",
      PROCESS_ZIP: "/api/v1/qto/process-zip",
      PRE_SCAN: "/api/v1/qto/pre-scan",
      PDF_TAKEOFF: "/api/v1/qto/pdf-takeoff",
      PDF_TAKEOFF_RECOMPUTE: "/api/v1/qto/pdf-takeoff/recompute",
      /** The takeoff as one Excel file: BOQ, steel lines with live formulas, what is open (no AI). */
      WORKBOOK: "/api/v1/qto/workbook",
      BOQ_PDF: "/api/v1/qto/boq-pdf",
      /** A BOQ at today's market prices of a country (no AI: the stored prices). */
      PRICE_BOQ: "/api/v1/qto/price-boq",
      /** Changes when a steel rule is confirmed or a default changes: open results are then run again. */
      STEEL_RULES_VERSION: "/api/v1/qto/steel-rules-version",
      /** Links to a takeoff: make one, list mine, stop one. */
      SHARES: "/api/v1/qto/shares",
      SHARE: "/api/v1/qto/shares/:shareId",
      /** Client BOQ (.xlsx / .csv) against the takeoff's BOQ, steel and concrete per element. */
      COMPARE_BOQ: "/api/v1/qto/compare-boq",
      /** Background jobs (PDF takeoff): status for polling, result when done, the user's active job. */
      JOBS_ACTIVE: "/api/v1/qto/jobs/active",
      JOB: "/api/v1/qto/jobs/:jobId",
      JOB_RESULT: "/api/v1/qto/jobs/:jobId/result",
      /** One of the uploaded files, by its place in the list of the job. */
      JOB_FILE: "/api/v1/qto/jobs/:jobId/files/:file",
    },
  },
  /** A shared takeoff: public, the id in the link is the key. */
  SHARE: {
    READ: "/api/v1/share/:shareId",
    ANSWERS: "/api/v1/share/:shareId/answers",
    VIEWS: "/api/v1/share/:shareId/views",
    PDF: "/api/v1/share/:shareId/boq.pdf",
    EXCEL: "/api/v1/share/:shareId/boq.xlsx",
  },
};

export default END_POINTS;
