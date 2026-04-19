/**
 * Paths for vite-plugin-prerender only — no imports that use `import.meta.env`
 * so `vite.config.ts` can load in Node without pulling in `routes.ts` / `app_constants`.
 */
export const prerenderPaths: string[] = [
  "/",
  "/pricing",
  "/how-it-works",
  "/contact",
  "/privacy-policy",
  "/terms-and-conditions",
  "/login",
  "/register",
];
