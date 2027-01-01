/**
 * Auth and role guards for whole route prefixes, mounted in server.ts before
 * the routers: a route added under a guarded prefix is protected by default.
 */
import type { Request, RequestHandler } from "express";

import CONFIG from "../config";
import END_POINTS from "../models/endpoints";
import { UserRole } from "../models/types/user";
import { authMiddleware } from "./authMiddleware";
import { createPrefixGuard, requireRole } from "@yasserzakywafaa/server-core";

const adminOnly = requireRole(UserRole.admin, UserRole.super_admin);

/** The steel rules are for admins until STEEL_RULES_ACCESS=users opens them to every signed-in user (to read). */
const steelRuleReaders: RequestHandler = (request, response, next) =>
  CONFIG.STEEL_RULES_ACCESS === "users" ? next() : adminOnly(request, response, next);

const normalise = (path: string) => path.toLowerCase().replace(/\/+$/, "");

const PUBLIC_PAYMENT_READS = new Set(
  [
    END_POINTS.PAYMENTS.CONFIG,
    END_POINTS.PAYMENTS.GET_PRICES_LIST,
    END_POINTS.PAYMENTS.GET_PRODUCTS_LIST_WITH_PRICES,
  ].map(normalise),
);

const isPublicPaymentRead = (request: Request) =>
  request.method === "GET" && PUBLIC_PAYMENT_READS.has(normalise(request.path));

const isStripeWebhook = (request: Request) =>
  request.method === "POST" && normalise(request.path) === normalise(END_POINTS.PAYMENTS.WEBHOOK);

export const apiGuard = createPrefixGuard([
  // Every dashboard route needs a signed-in user...
  { prefix: "/api/v1/dashboard", handlers: [authMiddleware] },
  // ...and user management / platform-wide counts need an admin.
  { prefix: "/api/v1/dashboard/admin", handlers: [adminOnly] },
  { prefix: "/api/v1/dashboard/users", handlers: [adminOnly] },
  { prefix: END_POINTS.DASHBOARD.OVERVIEW.GET_USERS_COUNT, handlers: [adminOnly] },
  { prefix: END_POINTS.DASHBOARD.STEEL_RULEBOOK.GET, handlers: [steelRuleReaders] },

  // QTO uploads and jobs (DWG/PDF parsing, AI takeoff).
  { prefix: "/api/v1/qto", handlers: [authMiddleware] },

  // Payments: pricing reads and the signed Stripe webhook stay public.
  {
    prefix: "/api/v1/payments",
    handlers: [authMiddleware],
    except: [isPublicPaymentRead, isStripeWebhook],
  },
  { prefix: END_POINTS.PAYMENTS.GET_SUBSCRIPTION_DETAILS, handlers: [authMiddleware] },

  // Scheduler endpoints are operator tools.
  { prefix: END_POINTS.SCHEDULE.GET_ALL_SCHEDULED_PROJECTS, handlers: [authMiddleware, adminOnly] },
  { prefix: "/api/v1/test-schedule", handlers: [authMiddleware, adminOnly] },
]);
