import { getBaseUrl, getImageUrl } from "src/shared/utils/schemaOrg";

import { PUBLIC_API_URL } from "src/application/shared/endpoints";
import { BlogPageShellProps, createBlogPages } from "@yasserzakywafaa/client-core/web/blog";

import { Box } from "@mui/material";
import { primaryAlpha } from "src/application/shared/themes";
import Page from "src/components/shared/Page/Page";
import { Scene } from "src/components/shared/Scene";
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
    <Box className="blog-content" sx={props.seo?.segment === routes.blog ? [frameSx, listSx] : frameSx}>
      {props.seo?.segment === routes.blog && (
        // In the empty half of the package's own head
        <Box sx={{ display: { xs: "none", md: "block" }, position: "absolute", top: 0, insetInlineEnd: 0, width: "44%", height: 284 }}>
          <Scene name="register" layout="box" />
        </Box>
      )}
      {children}
    </Box>
  </Page>
);

/** The CSS variables the package reads. Its own frame resolves them from the default (dark) scheme. */
const frameSx = {
  "--line": "var(--mui-palette-divider)",
  "--red": "var(--mui-palette-primary-main)",
  "--surface-panel": "var(--mui-palette-background-default)",
  "--surface-hover": primaryAlpha(0.04),
  "--block-bg": "#13376F",
  "--block-fg": "#fff",
  "--block-body": "#D5E1F5",
  "--header-h": "var(--header-height)",
  "--pad": { xs: "20px", md: "32px" },
  "--pad-cell": { xs: "20px", md: "28px" },
  border: 1,
  borderColor: "divider",
  borderRadius: 1,
  bgcolor: "background.paper",
  overflow: "hidden",
  position: "relative",
} as const;

/** The list page: the newest post across the full width, the others in two ruled columns. */
const listSx = {
  "& ol": { display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } },
  "& ol > li > a": { height: "100%", alignContent: "start" },
  "& ol > li:not(:first-of-type) > a": { gridTemplateColumns: "minmax(0, 1fr)", gap: 1 },
  "& ol > li:not(:first-of-type) .post-title": { fontSize: 20 },
  "& ol > li:not(:first-of-type) .post-title + p": { fontSize: "0.9375rem" },
  "& ol > li:first-of-type": { gridColumn: "1 / -1" },
  "& ol > li:first-of-type .post-title": { fontSize: { xs: 26, md: 34 } },
  "& ol > li:nth-of-type(even)": { borderInlineEnd: { md: "1px solid var(--line)" } },
} as const;

export const { BlogIndexPage, BlogPostPage } = createBlogPages({
  apiUrl: PUBLIC_API_URL,
  siteUrl: getBaseUrl(),
  Page: BlogPage,
  homePath: routes.features,
  blogPath: routes.blog,
  // The call to action under each post opens sign-up.
  ctaPath: () => routes.auth.register,
  frame: false,
  fontMono: "inherit",
  labelSx: { fontSize: 13, lineHeight: 1.5, color: "text.secondary" },
  // The publisher in the posts' JSON-LD.
  publisher,
});
