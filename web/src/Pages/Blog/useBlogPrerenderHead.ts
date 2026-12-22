import {
  createLocaleRouting,
  useLocaleContext,
} from "@yasserzakywafaa/client-core/web/i18n";
import { headTag, removeHeadTag } from "@yasserzakywafaa/client-core/web/framework";

import type { BlogPost } from "@yasserzakywafaa/client-core/web/blog";
import { createBreadcrumbSchema } from "@yasserzakywafaa/client-core/web";
import { getAbsoluteUrl } from "src/shared/utils/schemaOrg";
import { routes } from "src/application/routes";
import { useTranslation } from "react-i18next";

type Publisher = () => object;

/** The posts the build hands the prerender (see app/entry.server.tsx). */
const buildPosts = (): BlogPost[] =>
  (globalThis as { __PRERENDER_INJECTED?: { blog?: { posts?: BlogPost[] } } })
    .__PRERENDER_INJECTED?.blog?.posts ?? [];

/**
 * The head tags client-core's blog pages set in effects (useSchemaOrg,
 * useArticleHead), for the prerendered HTML. Same values as those effects;
 * in the browser this returns nothing and the effects run as before.
 */
export const useBlogPrerenderHead = (
  segment: string | undefined,
  publisher: Publisher,
): Array<[string, string]> => {
  const { locale, localeConfig } = useLocaleContext();
  const { t } = useTranslation("page");
  if (typeof window !== "undefined" || !segment) return [];

  const { buildLocalizedPath } = createLocaleRouting(localeConfig);
  const localized = (path: string) => buildLocalizedPath(locale, path);
  const crumbs = [
    { name: t("blog.breadcrumbHome"), url: localized(routes.features) },
    { name: t("blog.label"), url: localized(routes.blog) },
  ];
  const posts = buildPosts().filter((post) => post.language === locale);

  if (segment === routes.blog) {
    return [
      headTag.jsonLd("blog-breadcrumb-schema", createBreadcrumbSchema({ getAbsoluteUrl }, crumbs)),
      headTag.jsonLd("blog-schema", {
        "@context": "https://schema.org",
        "@type": "Blog",
        name: t("blog.pageTitle"),
        description: t("blog.seoDescription"),
        url: getAbsoluteUrl(localized(routes.blog)),
        inLanguage: locale,
        publisher: publisher(),
        blogPost: posts.slice(0, 20).map((post) => ({
          "@type": "BlogPosting",
          headline: post.title,
          url: getAbsoluteUrl(localized(`${routes.blog}/${post.slug}`)),
          datePublished: post.publishedAt,
          author: { "@type": "Person", name: post.author },
        })),
      }),
    ];
  }

  const post = posts.find((candidate) => `${routes.blog}/${candidate.slug}` === segment);
  if (!post) return [];
  const url = localized(segment);

  return [
    // useArticleHead: article metas, and no hreflang alternates on a post.
    headTag.meta("property", "og:type", "article"),
    headTag.meta("property", "article:published_time", post.publishedAt),
    headTag.meta("property", "article:modified_time", post.updatedAt),
    headTag.meta("property", "article:author", post.author),
    ...[...localeConfig.supportedLocales, "x-default"].map((hreflang) =>
      removeHeadTag(headTag.alternate(hreflang, "")[0]),
    ),
    headTag.jsonLd(
      "blog-post-breadcrumb-schema",
      createBreadcrumbSchema({ getAbsoluteUrl }, [...crumbs, { name: post.title, url }]),
    ),
    headTag.jsonLd("blog-post-schema", {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description: post.seoDescription || post.excerpt,
      datePublished: post.publishedAt,
      dateModified: post.updatedAt,
      inLanguage: post.language,
      keywords: post.tags.join(", ") || undefined,
      wordCount: post.body.split(/\s+/).filter(Boolean).length,
      mainEntityOfPage: { "@type": "WebPage", "@id": getAbsoluteUrl(url) },
      url: getAbsoluteUrl(url),
      author: { "@type": "Person", name: post.author },
      publisher: publisher(),
    }),
  ];
};
