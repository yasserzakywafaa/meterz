import { type RouteConfig, index, route } from "@react-router/dev/routes";

/**
 * "/" redirects to the visitor's locale, /sitemap.xml and /brand.md are generated; every
 * other path renders the existing app, whose declarative <Routes>
 * (src/application/AppContent.tsx) still do the matching.
 */
export default [
  index("routes/localeRedirect.tsx"),
  route("sitemap.xml", "routes/sitemap.xml.ts"),
  route("brand.md", "routes/brand.md.ts"),
  route("*", "routes/app.tsx"),
] satisfies RouteConfig;
