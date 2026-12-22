import { getBaseUrl, getImageUrl } from "src/shared/utils/schemaOrg";

import { PUBLIC_API_URL } from "src/application/shared/endpoints";
import { BlogPageShellProps, createBlogPages } from "@yasserzakywafaa/client-core/web/blog";

import Page from "src/components/shared/Page/Page";
import { routes } from "src/application/routes";
import { useBlogPrerenderHead } from "./useBlogPrerenderHead";

/*
 * The blog's list and post pages come from client-core; this is Meterz's part.
 * Posts are written by AI tools through the server's MCP connector (see MCP.md).
 * Text: the package has it in every language, and the `blog.*` keys in
 * src/i18n/locales/<language>/page.json replace it (titles, SEO, call to action).
 */
/** The publisher in the posts' JSON-LD. */
const publisher = () => ({
  "@type": "Organization",
  name: "Meterz",
  url: getBaseUrl(),
  logo: getImageUrl("/icons/icon_512x512.png"),
});

/**
 * The site's page shell, with the blog's head tags in the server-rendered
 * HTML; `blog-content` keeps the global link style (App.scss) off the blog's
 * own links.
 */
const BlogPage = ({ children, ...props }: BlogPageShellProps) => (
  <Page {...props} prerenderHead={useBlogPrerenderHead(props.seo?.segment, publisher)}>
    <div className="blog-content">{children}</div>
  </Page>
);

export const { BlogIndexPage, BlogPostPage } = createBlogPages({
  apiUrl: PUBLIC_API_URL,
  siteUrl: getBaseUrl(),
  Page: BlogPage,
  homePath: routes.features,
  blogPath: routes.blog,
  // The call to action under each post opens sign-up.
  ctaPath: () => routes.auth.register,
  // The publisher in the posts' JSON-LD.
  publisher,
});
