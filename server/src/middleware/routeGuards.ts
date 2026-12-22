/**
 * Prefix guards: protect whole route prefixes by default, before the routers
 * are mounted, so a new route can't forget its auth.
 *
 * Same API as `createPrefixGuard` / `requireRole` in
 * @yasserzakywafaa/server-core 0.19.0; switch to the package import once that
 * version is published.
 */
import type { NextFunction, Request, RequestHandler, Response } from "express";

export type PathMatcher = string | RegExp | ((request: Request) => boolean);

export interface PrefixGuard {
  /** e.g. "/api/v1/dashboard": the prefix itself and everything below it. */
  prefix: string;
  /** Run in order for every request under the prefix. */
  handlers: RequestHandler[];
  /** Requests that skip this guard: exact path, RegExp over the path, or predicate. */
  except?: PathMatcher[];
  /** Restrict `except` to these methods (default: any method). */
  exceptMethods?: string[];
}

const trimSlash = (value: string) => (value.length > 1 ? value.replace(/\/+$/, "") : value);

/** Case-insensitive, segment-aware ("/a/dashboard" does not cover "/a/dashboards"). */
export const pathIsUnder = (path: string, prefix: string): boolean => {
  const p = trimSlash(prefix).toLowerCase();
  const value = path.toLowerCase();
  return p === "/" || value === p || value.startsWith(`${p}/`);
};

const matches = (matcher: PathMatcher, request: Request, path: string) => {
  if (typeof matcher === "function") return matcher(request);
  if (matcher instanceof RegExp) return matcher.test(path);
  return trimSlash(matcher).toLowerCase() === trimSlash(path).toLowerCase();
};

const runHandlers = (handlers: RequestHandler[], request: Request, response: Response, next: NextFunction) => {
  let index = 0;
  const step = (error?: unknown): void => {
    if (error) return next(error);
    if (response.headersSent) return;
    const handler = handlers[index++];
    if (!handler) return next();
    try {
      const result = handler(request, response, step) as unknown;
      if (result && typeof (result as Promise<unknown>).catch === "function") {
        (result as Promise<unknown>).catch(step);
      }
    } catch (caught) {
      step(caught);
    }
  };
  step();
};

/** One middleware applying every guard whose prefix covers the request. Mount before the routers. */
export const createPrefixGuard = (guards: PrefixGuard[]): RequestHandler => {
  for (const guard of guards) {
    if (!guard.prefix.startsWith("/")) throw new Error(`createPrefixGuard: prefix must start with "/" (${guard.prefix})`);
    if (guard.handlers.length === 0) throw new Error(`createPrefixGuard: no handlers for ${guard.prefix}`);
  }
  return (request, response, next) => {
    const path = request.path || request.url.split("?")[0] || "/";
    const method = request.method.toUpperCase();
    const active = guards.filter((guard) => {
      if (!pathIsUnder(path, guard.prefix)) return false;
      const exempt = guard.except?.some((m) => matches(m, request, path)) ?? false;
      if (!exempt) return true;
      return guard.exceptMethods ? !guard.exceptMethods.map((m) => m.toUpperCase()).includes(method) : false;
    });
    if (active.length === 0) return next();
    runHandlers(active.flatMap((guard) => guard.handlers), request, response, next);
  };
};

/** 401 without a user, 403 unless `req.user.role` is one of `roles`. Use after the auth middleware. */
export const requireRole =
  (...roles: string[]): RequestHandler =>
  (request, response, next) => {
    const user = (request as Request & { user?: { role?: unknown } }).user;
    if (!user) {
      response.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (typeof user.role !== "string" || !roles.includes(user.role)) {
      response.status(403).json({ message: "Forbidden" });
      return;
    }
    next();
  };
