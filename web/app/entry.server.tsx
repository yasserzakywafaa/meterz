import type { EntryContext } from "react-router";
import { ServerRouter } from "react-router";
import { CacheProvider } from "@emotion/react";
import { I18nextProvider } from "react-i18next";

import i18n from "src/i18n/init";
import {
  createEmotionSsr,
  insertIntoHead,
  renderDocumentToString,
  runWithPrerenderInjected,
} from "@yasserzakywafaa/client-core/web/framework/server";
import {
  HeadCollector,
  blogMorePostsScript,
  blogPageResponse,
  fetchBlogPosts,
  isBlogPath,
  prerenderPathMeta,
  renderHeadTags,
  type HeadTags,
} from "@yasserzakywafaa/client-core/web/framework";
import { resolveAppUrl, resolveBlogBuildApi } from "src/application/shared/buildEnv";
import { isPrerenderedPath, prerenderPaths } from "src/application/routes";
import { languageForPath } from "src/i18n/languageForPath";
import { defaultHead } from "./document/defaultHead";
import staticHead from "./document/staticHead.html?raw";

/** App pages rendered as the shell: sign-in, the public demo, shared takeoffs, onboarding and the dashboard. */
const APP_SHELL_PATH =
  /^\/(demo|share\/[\w-]+|login|register|logout|unauthorized|onboarding\/workspace|dashboard(\/.*)?)$/;

/**
 * Renders a page to complete HTML: the prerendered public pages at build
 * time, and the blog and app shell on request (Vercel).
 */
export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
) {
  // Prerender requests come as /en/ (a folder's index.html).
  const pathname = new URL(request.url).pathname.replace(/(.)\/+$/, "$1");

  // A missing build file is a plain 404, never the app (or a cached page).
  if (pathname.startsWith("/assets/")) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const isBlog = isBlogPath(pathname);
  const blog = isBlog
    ? await fetchBlogPosts(resolveBlogBuildApi(import.meta.env), { maxAgeMs: 60_000 })
    : { posts: [], ok: true };
  const { posts } = blog;
  const language = isPrerenderedPath(pathname) ? languageForPath(pathname) : "en";
  // Hooks read the per-request instance; the global one serves non-hook reads.
  const i18nForRequest = i18n.cloneInstance({ lng: language });
  await i18n.changeLanguage(language);

  const emotion = createEmotionSsr({ key: "css" });
  const pageHead: HeadTags = new Map();
  // window.__PRERENDER_INJECTED for this render only (browser code reads it).
  const html = await runWithPrerenderInjected(
    // ok: false (API refresh failed): a post missing from `posts` isn't a 404.
    { isPrerendering: true, blog: { posts, ok: blog.ok } },
    () =>
      renderDocumentToString(
        <I18nextProvider i18n={i18nForRequest}>
          <CacheProvider value={emotion.cache}>
            <HeadCollector tags={pageHead}>
              <ServerRouter context={routerContext} url={request.url} />
            </HeadCollector>
          </CacheProvider>
        </I18nextProvider>,
      ),
  );

  const origin = resolveAppUrl(import.meta.env);
  // Styles right after the viewport meta (charset stays first); page tags,
  // static head and the prerender path before </head>.
  const viewport = /<meta name="viewport"[^>]*>/;
  let document = insertIntoHead(html, emotion.styleTags(html), viewport);
  document = insertIntoHead(
    document,
    [
      renderHeadTags(defaultHead(origin), pageHead),
      staticHead.trim().replace(/__APP_URL__/g, origin),
      prerenderPathMeta(pathname),
      blogMorePostsScript(pathname, posts),
    ].join("\n"),
  );

  responseHeaders.set("Content-Type", "text/html; charset=utf-8");
  const { status, cacheControl } = blogPageResponse(pathname, blog);
  if (isBlog) responseHeaders.set("Cache-Control", cacheControl);
  // Unknown paths keep the app's "not found" page, sent as a 404 (not indexed).
  const isKnown =
    pathname === "/" ||
    prerenderPaths.includes(pathname) ||
    isBlog ||
    APP_SHELL_PATH.test(pathname);
  if (!isKnown) responseHeaders.set("X-Robots-Tag", "noindex");
  return new Response(document, {
    headers: responseHeaders,
    status: status === 404 || !isKnown ? 404 : responseStatusCode,
  });
}
