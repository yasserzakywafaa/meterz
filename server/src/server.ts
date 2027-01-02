import { closeDatabase, database, databaseInit } from "./models/mongoDb";
import { createBlogMcp } from "@yasserzakywafaa/server-core";
import express, { NextFunction, Request, Response } from "express";

import CONFIG from "./config";
import { agendaInit } from "./services/agenda/agendaService";
import authRoutes from "./routes/authRoutes";
import compression from "compression";
import contactRoutes from "./routes/contactRoutes";
import cookieParser from "cookie-parser";
import dashboardRoutes from "./routes/dashboardRoutes";
import demoRoutes from "./routes/demoRoutes";
import handleCorsConfig from "./cors-config";
import helmet from "helmet";
import { initializePassport } from "./services/passportService";
import knowledgeBaseRoutes from "./routes/knowledgeBaseRoutes";
import marketPriceRoutes from "./routes/marketPriceRoutes";
import { createMarketPriceIndexes } from "./services/marketPrices/MarketPriceService";
import paymentWebhooksRouter from "./routes/paymentsWebhooksRoutes";
import { apiGuard } from "./middleware/apiGuards";
import paymentsRoutes from "./routes/paymentsRoutes";
import rateLimit from "express-rate-limit";
import { createJobIndexes } from "./services/qtoJobs";
import { cleanStorage } from "./services/storageCleanup";
import { recoverTakeoffs } from "./services/takeoffs";
import { keepAiRecords } from "./services/ai/database";
import scheduleRoutes from "./routes/scheduleRoutes";
import shareRoutes from "./routes/shareRoutes";
import { createShareIndexes } from "./services/takeoffShares";
import testRoutes from "./routes/testRoutes";
import workspaceRoutes from "./routes/workspaceRoutes";

const expressApp = express();

const getPort = (): string | undefined => {
  // If process.env.PORT is set, use it.
  if (process.env.PORT) return process.env.PORT;

  switch (true) {
    case CONFIG.IS_DEV:
      return CONFIG.DEV_PORT;
    case CONFIG.IS_PROD:
      return CONFIG.PROD_PORT;
    default:
      return "16002";
  }
};
const PORT = getPort();

// CORS configuration
handleCorsConfig(expressApp);

// Place here because Stripe gateway need the request raw body
// which is manipulated but the "express.json()" middleware
expressApp.use(paymentWebhooksRouter);

// Security middleware
expressApp.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "img-src": ["'self'", CONFIG.APP_URL],
      },
    },
  }),
);
expressApp.disable("x-powered-by");

// Middleware
expressApp.use(express.json({ limit: "5mb" }));
expressApp.use(cookieParser());
expressApp.use(compression());
expressApp.use(express.urlencoded({ extended: true, limit: "5mb" }));
// Trusts the first proxy in the X-Forwarded-For header
expressApp.set("trust proxy", 1);
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // Limit each IP to 500 requests per window
  // job status polling (every few seconds while an AI takeoff runs) is cheap; it is authenticated,
  // or has its own limit (demo, see demoRoutes)
  skip: (req) =>
    req.method === "GET" &&
    (req.path.startsWith("/api/v1/qto/jobs/") || req.path.startsWith("/api/v1/demo/qto/jobs/")),
});
// Apply the rate limiter globally
expressApp.use(limiter);

// Initialize Passport
initializePassport();

// Auth / role guards for whole route prefixes (dashboard, qto, payments, schedule).
expressApp.use(apiGuard);

// Mount API routes
expressApp.use(testRoutes);
expressApp.use(authRoutes);
expressApp.use(contactRoutes);
expressApp.use(paymentsRoutes);
expressApp.use(scheduleRoutes);
expressApp.use(dashboardRoutes);
expressApp.use(demoRoutes);
expressApp.use(shareRoutes);
expressApp.use(workspaceRoutes);
expressApp.use(knowledgeBaseRoutes);
expressApp.use(marketPriceRoutes);
// MCP connector for AI tools (Claude, ChatGPT, the SwissLII gateway) + public blog read API, from server-core.
// Settings from env: MCP_KEYS, MCP_SITE_NAME, MCP_SITE_ABOUT, BLOG_LANGUAGES (see MCP.md).
expressApp.use(createBlogMcp({ getDb: () => database, siteUrl: CONFIG.APP_URL }));

// 404 Handler
expressApp.use((req: Request, res: Response) => {
  res.status(404).json({ error: "🙁 Endpoint not found" });
});

// Central error handler
expressApp.use(
  (err: Error, req: Request, res: Response, next: NextFunction) => {
    console.error(`❌ [${new Date().toISOString()}] Error: ${err.stack}`);
    res.status(500).json({
      error: CONFIG.IS_PROD ? "❌ Internal server error" : err.message,
      stack: CONFIG.IS_DEV ? err.stack : undefined,
    });
  },
);

const startServer = async () => {
  try {
    // Await MongoDB database connection initialization
    await databaseInit();
    try {
      await createJobIndexes();
    } catch (err) {
      console.error("❌ QTO jobs init:", err);
    }
    // takeoffs run in this process: those a restart cut off are taken up again once they are silent for two minutes
    const recover = () => recoverTakeoffs().catch((err) => console.error("❌ Takeoffs to take up again:", err));
    void recover();
    setInterval(recover, 60_000).unref();
    try {
      await keepAiRecords();
    } catch (err) {
      console.error("❌ AI cost records:", err);
    }
    try {
      await createMarketPriceIndexes();
    } catch (err) {
      console.error("❌ Market price indexes:", err);
    }
    try {
      await createShareIndexes();
    } catch (err) {
      console.error("❌ Share link indexes:", err);
    }
    // Await Agenda initialization
    await agendaInit();
    // also now: results from before this version are moved out of the database without waiting for the night
    void cleanStorage();

    const server = expressApp.listen(PORT, (): void => {
      console.log("🎯 Server running on:>>>", {
        PORT,
        ENVIRONMENT: CONFIG.NODE_ENV,
      });
    });

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      console.log(`Received ${signal}, shutting down...`);
      server.close(async () => {
        // Add any cleanup tasks here
        await closeDatabase();
        console.log("🚪 HTTP server closed!");
        process.exit(0);
      });
    };

    // Handle graceful shutdown
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error("🤓  Server startup error:", error);
  }
};

startServer(); // Call the async function to start the server

module.exports = expressApp;
