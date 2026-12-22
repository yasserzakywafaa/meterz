import {
  SITEMAP_CACHE_CONTROL,
  blogPostPath,
  buildSitemapXml,
  fetchBlogPosts,
  type SitemapEntry,
} from "@yasserzakywafaa/client-core/web/framework";
import { resolveAppUrl, resolveBlogBuildApi } from "src/application/shared/buildEnv";
import { sitemapPaths } from "src/application/routes";

/**
 * /sitemap.xml: the indexable public pages (locale homes first in priority)
 * and every published post. Rendered on request and cached at the CDN, so a
 * new post shows up without a redeploy. Not cached when the blog API
 * couldn't be reached, so it never sticks without posts.
 */
export async function loader() {
  const { posts, ok } = await fetchBlogPosts(resolveBlogBuildApi(import.meta.env), {
    maxAgeMs: 60_000,
  });

  const entries: SitemapEntry[] = [
    ...sitemapPaths.map((path) => ({
      path,
      priority: /^\/[a-z]{2}$/.test(path) ? "1.0" : "0.7",
    })),
    // A post exists in one language: its own URL only, no hreflang alternates.
    ...posts.map((post) => ({
      path: blogPostPath(post),
      priority: "0.6",
      lastmod: post.updatedAt,
    })),
  ];

  return new Response(buildSitemapXml(resolveAppUrl(import.meta.env), entries), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": ok ? SITEMAP_CACHE_CONTROL : "no-store",
    },
  });
}
