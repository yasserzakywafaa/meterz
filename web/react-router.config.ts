import type { Config } from "@react-router/dev/config";
import { vercelPreset } from "@vercel/react-router/vite";

import { prerenderPaths } from "./src/application/routes";

/**
 * The public pages are prerendered; the blog and sitemap.xml are rendered on
 * request (CDN-cached), so a new post is live without a redeploy. Every other
 * path (login, onboarding, dashboard) gets the app shell.
 */
export default {
  appDirectory: "app",
  buildDirectory: "build",
  ssr: true,
  presets: [vercelPreset()],
  prerender: () => prerenderPaths.filter((path) => !/\/blog$/.test(path)),
  // Three routes: ship the manifest in the page, so an offline PWA launch
  // (/ -> /en) needs no /__manifest request.
  routeDiscovery: { mode: "initial" },
} satisfies Config;
