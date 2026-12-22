import {
  createLocaleRouting,
  useLocaleContext,
} from "@yasserzakywafaa/client-core/web/i18n";
import {
  headTag,
  removeHeadTag,
  useServerHead,
} from "@yasserzakywafaa/client-core/web/framework";

import APP_CONSTANTS from "src/application/shared/app_constants";
import type { PageProps } from "./Page";

/**
 * The head tags client-core usePageSeo sets in the browser, reported to the
 * server render so the HTML ships with them. Keep in step with usePageSeo;
 * in the browser this does nothing.
 */
export const usePrerenderHead = ({
  title,
  seo,
  noIndex = false,
  prerenderHead = [],
}: PageProps) => {
  const { locale, localeConfig } = useLocaleContext();
  const isServer = typeof window === "undefined";

  useServerHead(
    isServer
      ? [
          headTag.title(title),
          headTag.meta(
            "name",
            "robots",
            noIndex ? "noindex, follow" : "index, follow",
          ),
          ...(seo ? seoTags(seo, title, locale, localeConfig) : CLEARED_TAGS),
          ...prerenderHead,
        ]
      : null,
  );
};

type LocaleConfig = ReturnType<typeof useLocaleContext>["localeConfig"];

/** Same tags as client-core usePageSeo. */
const seoTags = (
  seo: NonNullable<PageProps["seo"]>,
  title: string,
  locale: string,
  localeConfig: LocaleConfig,
) => {
  const routing = createLocaleRouting(localeConfig);
  const origin = APP_CONSTANTS.APP_URL.replace(/\/$/, "");
  const url = (forLocale: string) =>
    `${origin}${routing.buildLocalizedPath(forLocale, seo.segment)}`;
  const canonicalUrl = url(locale);
  const ogLocale = (localeConfig.localeOgMap as Record<string, string>)[locale];

  return [
    headTag.meta("name", "description", seo.description),
    headTag.meta("property", "og:title", title),
    headTag.meta("property", "og:description", seo.description),
    headTag.meta("property", "og:url", canonicalUrl),
    ...(ogLocale ? [headTag.meta("property", "og:locale", ogLocale)] : []),
    headTag.meta("name", "twitter:title", title),
    headTag.meta("name", "twitter:description", seo.description),
    headTag.canonical(canonicalUrl),
    ...localeConfig.supportedLocales.map((supported: string) =>
      headTag.alternate(supported, url(supported)),
    ),
    headTag.alternate("x-default", url(localeConfig.defaultLocale)),
  ];
};

/** Pages without `seo`: usePageSeo removes the indexable tags. */
const CLEARED_TAGS = [
  removeHeadTag("link:canonical"),
  removeHeadTag("meta:name:description"),
  removeHeadTag("meta:property:og:title"),
  removeHeadTag("meta:property:og:description"),
  removeHeadTag("meta:property:og:url"),
  removeHeadTag("meta:property:og:locale"),
  removeHeadTag("meta:name:twitter:title"),
  removeHeadTag("meta:name:twitter:description"),
];
