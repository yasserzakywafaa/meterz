import dotenv from "dotenv";
import path from "path";

dotenv.config();

const CONFIG = {
  DEV_PORT: process.env.DEV_PORT,
  PROD_PORT: process.env.PROD_PORT,

  // Environment
  NODE_ENV: process.env.NODE_ENV,
  IS_LOCAL: process.env.NODE_ENV === "local",
  IS_DEV: process.env.NODE_ENV === "development",
  IS_PROD: process.env.NODE_ENV === "production",
  LOCAL_CLIENT_URL: process.env.LOCAL_CLIENT_URL,
  LOCAL_SERVER_URL: process.env.LOCAL_SERVER_URL,

  // Public URLs
  PUBLIC_URLS_SERVER_DEV: process.env.PUBLIC_URLS_SERVER_DEV,
  PUBLIC_URLS_SERVER_PROD: process.env.PUBLIC_URLS_SERVER_PROD,
  PUBLIC_URLS_CLIENT_DEV: process.env.PUBLIC_URLS_CLIENT_DEV,
  PUBLIC_URLS_CLIENT_PROD: process.env.PUBLIC_URLS_CLIENT_PROD,

  //  Encryption
  ENCRYPTION_PASSWORD: process.env.ENCRYPTION_PASSWORD,
  ENCRYPTION_SALT: process.env.ENCRYPTION_SALT,

  // Paths
  FRONTEND_DEV_PATH: path.resolve("../web/public"),
  FRONTEND_BUILD_PATH: path.resolve("../web/dist"),
  SERVE_STATIC_CONTENT: process.env.SERVE_STATIC_CONTENT,

  // GitLab
  GITLAB: {
    GITLAB_PROJECT_ID: process.env.GITLAB_PROJECT_ID,
    GITLAB_ACCESS_TOKEN: process.env.GITLAB_ACCESS_TOKEN,
    FILE_URL: (projectId: string, filePath: string, branch: string) =>
      `https://gitlab.com/api/v4/projects/${projectId}/repository/files/${encodeURIComponent(
        filePath,
      )}/raw?ref=${branch}`,
    UPDATE_URL: (projectId: string) =>
      `https://gitlab.com/api/v4/projects/${projectId}/repository/commits`,
    SITEMAP_PATH: (sitemapFileName: string) =>
      `web/public/sitemaps/${sitemapFileName}`,
  },

  // Google Service Account
  GOOGLE_TYPE: process.env.GOOGLE_TYPE,
  GOOGLE_PROJECT_ID: process.env.GOOGLE_PROJECT_ID,
  GOOGLE_PRIVATE_KEY_ID: process.env.GOOGLE_PRIVATE_KEY_ID,
  GOOGLE_PRIVATE_KEY: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"), // Fix newline formatting,
  GOOGLE_CLIENT_EMAIL: process.env.GOOGLE_CLIENT_EMAIL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_AUTH_URI: process.env.GOOGLE_AUTH_URI,
  GOOGLE_TOKEN_URI: process.env.GOOGLE_TOKEN_URI,
  GOOGLE_AUTH_PROVIDER_CERT_URL: process.env.GOOGLE_AUTH_PROVIDER_CERT_URL,
  GOOGLE_CLIENT_CERT_URL: process.env.GOOGLE_CLIENT_CERT_URL,
  GOOGLE_UNIVERSE_DOMAIN: process.env.GOOGLE_UNIVERSE_DOMAIN,

  // // APIs keys for AI

  // OpenRouter: every AI call goes through it. We choose the model, OpenRouter the provider.
  OPENROUTER_API_KEY:
    process.env.NODE_ENV === "development"
      ? process.env.OPENROUTER_API_KEY_DEV
      : process.env.OPENROUTER_API_KEY_PROD,
  OPENROUTER_DEFAULT_MODEL_NAME:
    process.env.OPENROUTER_DEFAULT_MODEL_NAME || "openai/gpt-5-mini",
  OPENROUTER_WEB_BROWSE_MODEL:
    process.env.OPENROUTER_WEB_BROWSE_MODEL || "openai/gpt-5-mini:online",
  // Public material prices (Market prices page): web-browsing model, fetched daily at 03:00 UTC
  MARKET_PRICES_MODEL:
    process.env.MARKET_PRICES_MODEL ||
    process.env.OPENROUTER_WEB_BROWSE_MODEL ||
    "openai/gpt-5-mini:online",
  MARKET_PRICES_DAILY: process.env.MARKET_PRICES_DAILY !== "false",
  // Vision-capable model for PDF/drawing takeoff (images + files).
  // Verify the exact slug on OpenRouter before changing the default.
  OPENROUTER_VISION_MODEL_NAME:
    process.env.OPENROUTER_VISION_MODEL_NAME || "anthropic/claude-opus-5.5",

  /** What the AI of a takeoff may cost (USD), and how long its records are kept. Models and thinking per pass: services/ai/router.ts. */
  AI: {
    /** One PDF takeoff on /demo. */
    DEMO_LIMIT_USD: Number(process.env.AI_DEMO_LIMIT_USD) || 4,
    /** One takeoff of DWG files or models on /demo. */
    DEMO_LIMIT_USD_CAD: Number(process.env.AI_DEMO_LIMIT_USD_CAD) || 1.5,
    /** All demo takeoffs of 24 hours together; after that they carry on without AI. */
    DEMO_LIMIT_USD_PER_DAY: Number(process.env.AI_DEMO_LIMIT_USD_PER_DAY) || 60,
    /** Of that, for each PDF plan the AI has to read; plans the software covers, notes and details add nothing. */
    DEMO_LIMIT_USD_PER_SHEET: Number(process.env.AI_DEMO_LIMIT_USD_PER_SHEET) || 0.5,
    /** One takeoff of a signed-in user, however many sheets it has. */
    LIMIT_USD: Number(process.env.AI_LIMIT_USD) || 15,
    /** Of that, for each plan the AI has to read (for a DWG: each view). */
    LIMIT_USD_PER_SHEET: Number(process.env.AI_LIMIT_USD_PER_SHEET) || 0.5,
    /** Same sheet, same question: answer from the store. */
    STORE_ANSWERS: process.env.AI_STORE_ANSWERS !== "false",
    KEEP_ANSWERS_DAYS: Number(process.env.AI_KEEP_ANSWERS_DAYS) || 30,
    KEEP_COSTS_DAYS: Number(process.env.AI_KEEP_COSTS_DAYS) || 180,
  },

  /** Takeoffs one signed-in user can start. */
  TAKEOFF_LIMITS: {
    PER_HOUR: Number(process.env.TAKEOFFS_PER_HOUR) || 10,
    PER_DAY: Number(process.env.TAKEOFFS_PER_DAY) || 40,
  },

  // PDF + AI takeoff (vector PDF drawings -> labelled geometry -> BOQ)
  PDF_TAKEOFF: {
    ENABLED: process.env.PDF_TAKEOFF_ENABLED !== "false",
    MAX_FILES: Number(process.env.PDF_TAKEOFF_MAX_FILES) || 10,
    MAX_FILE_SIZE_MB: Number(process.env.PDF_TAKEOFF_MAX_FILE_SIZE_MB) || 50,
    MAX_PAGES_PER_FILE: Number(process.env.PDF_TAKEOFF_MAX_PAGES) || 30,
    /** A plan the software reads completely is not sent to the AI. */
    CODE_FIRST: process.env.PDF_TAKEOFF_CODE_FIRST !== "false",
    /** Sheets of one takeoff the AI reads, the plans first. The steel reader reads every sheet: it uses no AI. */
    MAX_SHEETS: Number(process.env.PDF_TAKEOFF_MAX_SHEETS) || 60,
    MAX_POLYGONS_PER_PAGE: Number(process.env.PDF_TAKEOFF_MAX_POLYGONS) || 600,
    MAX_POLYGONS_PER_VIEW: Number(process.env.PDF_TAKEOFF_MAX_POLYGONS_PER_VIEW) || 200,
    /** Plan views labelled per sheet (one AI call each, plus one per sheet). */
    MAX_VIEWS_PER_SHEET: Number(process.env.PDF_TAKEOFF_MAX_VIEWS_PER_SHEET) || 6,
    /** Parallel AI calls (one per sheet). */
    CONCURRENCY: Number(process.env.PDF_TAKEOFF_CONCURRENCY) || 3,
    /** AI checks the finished takeoff drawn over the sheet: "flagged" (default: only sheets where something looks wrong), "all" or "false". */
    REVIEW_PASS: ["false", "all"].includes(process.env.PDF_TAKEOFF_REVIEW_PASS ?? "") ? (process.env.PDF_TAKEOFF_REVIEW_PASS as "false" | "all") : "flagged",
    /** AI links what the code could not join on a steel plan (one extra call per plan that needs it). It only points at ids. */
    STEEL_LINK_PASS: process.env.PDF_TAKEOFF_STEEL_LINK_PASS !== "false",
    /** Cache extraction results by file content for a few hours (re-runs skip extraction). */
    CACHE: process.env.PDF_TAKEOFF_CACHE !== "false",
    /** Max characters of drawing text sent per sheet. */
    MAX_TEXT_CHARS: Number(process.env.PDF_TAKEOFF_MAX_TEXT_CHARS) || 24000,
  },

  /** Who may read the steel rules page: "admins" (default, also for any other value) or "users" (everyone signed in). Only admins ever change them. */
  STEEL_RULES_ACCESS: process.env.STEEL_RULES_ACCESS === "users" ? "users" : "admins",

  /** Public demo takeoff (/demo): anyone can run it, and each run costs AI calls, so it is capped. */
  DEMO: {
    ENABLED: process.env.DEMO_ENABLED !== "false",
    MAX_FILES: Number(process.env.DEMO_MAX_FILES) || 10,
    /** Bar schedules (spreadsheets) on top of these: small, and read without AI. */
    MAX_SCHEDULES: Number(process.env.DEMO_MAX_SCHEDULES) || 20,
    /** All files of one upload together. */
    MAX_UPLOAD_MB: Number(process.env.DEMO_MAX_UPLOAD_MB) || 200,
    /** Takeoffs one visitor (IP) can start per hour. */
    TAKEOFFS_PER_HOUR: Number(process.env.DEMO_TAKEOFFS_PER_HOUR) || 5,
    /** Takeoffs all visitors together can start per day. */
    TAKEOFFS_PER_DAY: Number(process.env.DEMO_TAKEOFFS_PER_DAY) || 100,
    /** How long an admin can open the full result of a demo takeoff. */
    KEEP_RESULTS_DAYS: Number(process.env.DEMO_KEEP_RESULTS_DAYS) || 30,
    /** Sheets of one demo takeoff the AI reads (see PDF_TAKEOFF.MAX_SHEETS). */
    MAX_SHEETS: Number(process.env.DEMO_MAX_SHEETS) || 20,
    /** Takeoffs running at once, so demo visitors can't starve signed-in users. */
    MAX_CONCURRENT: Number(process.env.DEMO_MAX_CONCURRENT) || 2,
    /** Development: read the sample drawings from this folder instead of S3. */
    SAMPLES_DIR: process.env.DEMO_SAMPLES_DIR || "",
  },

  /** DWG/DXF takeoff review: the takeoff drawn over the plan, checked by the vision model (flags only). */
  DWG_REVIEW: {
    ENABLED: process.env.DWG_REVIEW_PASS !== "false",
    /** Overlay tiles rendered per file (about 20 m of plan each). */
    MAX_TILES: Number(process.env.DWG_REVIEW_MAX_TILES) || 12,
    /** Views reviewed per file (one AI call each). */
    MAX_VIEWS: Number(process.env.DWG_REVIEW_MAX_VIEWS) || 6,
    /** Max characters of the item table sent per view. */
    MAX_TABLE_CHARS: Number(process.env.DWG_REVIEW_MAX_TABLE_CHARS) || 20000,
  },

  /**
   * Hybrid DWG/DXF takeoff: the vision model reads each view (schedules, levels, counts, bars) and
   * one text call merges them; code measures the geometry and does all the maths.
   * About (views + 1) AI calls per upload; DWG_HYBRID_PASS=false turns it off.
   */
  DWG_HYBRID: {
    ENABLED: process.env.DWG_HYBRID_PASS !== "false",
    /** Views read per upload (one vision call each). */
    MAX_VIEWS: Number(process.env.DWG_HYBRID_MAX_VIEWS) || 30,
    /** Rendered tiles per file. */
    MAX_TILES: Number(process.env.DWG_HYBRID_MAX_TILES) || 40,
    /** Parallel vision calls. */
    CONCURRENCY: Number(process.env.DWG_HYBRID_CONCURRENCY) || 6,
    /** Max characters of view text + layer table per call. */
    MAX_TEXT_CHARS: Number(process.env.DWG_HYBRID_MAX_TEXT_CHARS) || 12000,
    /** Max characters of the merge call input. */
    MAX_MERGE_CHARS: Number(process.env.DWG_HYBRID_MAX_MERGE_CHARS) || 60000,
  },

  // Database
  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_URI_DEV: process.env.MONGODB_URI_DEV,
  MONGODB_URI_PROD: process.env.MONGODB_URI_PROD,

  // Hosting
  HOST_AWS_S3_BUCKET_NAME: process.env.HOST_AWS_S3_BUCKET_NAME,
  HOST_AWS_S3_KEY_PREFIX_DEV: process.env.HOST_AWS_S3_KEY_PREFIX_DEV,
  HOST_AWS_S3_KEY_PREFIX_PROD: process.env.HOST_AWS_S3_KEY_PREFIX_PROD,
  HOST_AWS_ACCESS_KEY: process.env.HOST_AWS_ACCESS_KEY,
  HOST_AWS_SECRET_KEY: process.env.HOST_AWS_SECRET_KEY,
  HOST_AWS_REGION: process.env.HOST_AWS_REGION,

  // --- Email Service ---
  SMTP: process.env.SMTP,
  SMTP_PORT: process.env.SMTP_PORT,
  EMAIL: process.env.EMAIL,

  // Contact form anti-spam (Cloudflare Turnstile secret; the site key is REACT_APP_TURNSTILE_SITE_KEY on the web app)
  TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY ?? "",
  CONTACT_RATE_LIMIT_MAX: Number(process.env.CONTACT_RATE_LIMIT_MAX) || 5,
  CONTACT_RATE_LIMIT_WINDOW_MS: Number(process.env.CONTACT_RATE_LIMIT_WINDOW_MS) || 10 * 60_000,
  EMAIL_PASSWORD: process.env.EMAIL_PASSWORD,
  // Gmail OAuth2 for Google
  GMAIL_SENDER: process.env.GMAIL_SENDER,
  GMAIL_FORWARD_TO: process.env.GMAIL_FORWARD_TO,
  GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID,
  GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET,
  GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN,

  // Analytics
  GOOGLE_ANALYTICS_MEASUREMENT_ID: process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID,
  GOOGLE_ANALYTICS_API_SECRET: process.env.GOOGLE_ANALYTICS_API_SECRET,
  GOOGLE_ANALYTICS_TRACKING_URL: (MEASUREMENT_ID: string, API_SECRET: string) =>
    `https://www.google-analytics.com/mp/collect?measurement_id=${MEASUREMENT_ID}&api_secret=${API_SECRET}`,

  // Stripe [TEST]
  STRIPE_TEST_PUB_KEY: process.env.STRIPE_TEST_PUB_KEY,
  STRIPE_TEST_SECRET_KEY: process.env.STRIPE_TEST_SECRET_KEY,
  STRIPE_TEST_WEBHOOK_SECRET: process.env.STRIPE_TEST_WEBHOOK_SECRET,

  // Stripe [LIVE]
  STRIPE_LIVE_PUB_KEY: process.env.STRIPE_LIVE_PUB_KEY,
  STRIPE_LIVE_SECRET_KEY: process.env.STRIPE_LIVE_SECRET_KEY,
  STRIPE_LIVE_WEBHOOK_SECRET: process.env.STRIPE_LIVE_WEBHOOK_SECRET,

  // Auth
  GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  LINKEDIN_CLIENT_ID: process.env.LINKEDIN_CLIENT_ID,
  LINKEDIN_CLIENT_SECRET: process.env.LINKEDIN_CLIENT_SECRET,
  OAUTH_CALLBACK_URL: (baseURL: string, userId: string, provider: string) =>
    `${baseURL}?authStatus=success&provider=${provider}&userId=${userId}`,
  JWT_SECRET: process.env.JWT_SECRET,
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_VERIFY_SERVICE_SID: process.env.TWILIO_VERIFY_SERVICE_SID,
  PHONE_OTP_EXPIRY_SECONDS: Number(process.env.PHONE_OTP_EXPIRY_SECONDS) || 300,
  PHONE_OTP_MAX_ATTEMPTS: Number(process.env.PHONE_OTP_MAX_ATTEMPTS) || 5,

  // App Constants
  MAX_PROJECTS_LIMIT_FREE: 4,
  MAX_PROJECTS_LIMIT_LITE: 20,
  MAX_PROJECTS_LIMIT_BASIC: 50,
  MAX_PROJECTS_LIMIT_ESSENTIAL: 100,
  MAX_PROJECTS_LIMIT_PREMIUM: 500,

  // AI Token Limits (1 token ≈ 0.75 words, 1 word ≈ 1.33 tokens)
  AI_MAX_TOKENS: {
    URL_FETCH: 2000, // URL data fetching
    DEFAULT: 4000, // Default for general content
    KB_EXTRACTION: 16384, // Knowledge base document extraction (large JSON output; avoid truncation)
    PDF_TAKEOFF: 16384, // PDF drawing takeoff (per-sheet structured JSON)
  },

  // Knowledge Base
  KNOWLEDGE_BASE: {
    MAX_FILE_SIZE_MB: Number(process.env.KB_MAX_FILE_SIZE_MB) || 20,
    MAX_DOCUMENTS_PER_WORKSPACE:
      Number(process.env.KB_MAX_DOCUMENTS_PER_WORKSPACE) || 100,
    AI_EXTRACTION_MAX_CHARS:
      Number(process.env.KB_AI_EXTRACTION_MAX_CHARS) || 50000,
    ALLOWED_MIME_TYPES: [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ] as string[],
  },
  // App Main URL
  APP_URL:
    process.env.LOCAL_CLIENT_URL ||
    (process.env.NODE_ENV === "development"
      ? "https://dev.meterz.swisslii.com"
      : "https://meterz.swisslii.com"),

  SERVER_URL:
    process.env.LOCAL_SERVER_URL ||
    (process.env.NODE_ENV === "development"
      ? "https://api-dev.meterz.swisslii.com"
      : "https://api-meterz.swisslii.com"),

  APP_DOCS_LINK:
    process.env.NODE_ENV === "development"
      ? "https://docs-dev.meterz.swisslii.com"
      : "https://docs.meterz.swisslii.com",
};

export default CONFIG;
