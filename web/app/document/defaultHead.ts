import { headTag, type HeadTags } from "@yasserzakywafaa/client-core/web/framework";

const TITLE = "Meterz: Project Generation for Tendering Agencies";
const DESCRIPTION =
  "Scale your agency's content production with Meterz's automated bulk project generation. Create projects for multiple clients with automation, and enterprise-grade features.";

/**
 * Default title and share tags (what index.html had). A page's own tags
 * replace these by key; the app shell keeps them.
 */
export const defaultHead = (origin: string): HeadTags =>
  new Map([
    headTag.title(TITLE),
    headTag.meta("name", "description", DESCRIPTION),
    headTag.meta("name", "robots", "index, follow"),
    headTag.meta("property", "og:url", origin),
    headTag.meta("property", "og:type", "website"),
    headTag.meta("property", "og:title", TITLE),
    headTag.meta("property", "og:description", DESCRIPTION),
    headTag.meta("property", "og:image", "/icons/icon_512x512.png"),
    headTag.meta("name", "twitter:card", "summary_large_image"),
    headTag.meta("name", "twitter:title", TITLE),
    headTag.meta("name", "twitter:description", DESCRIPTION),
    headTag.meta("name", "twitter:image", "/icons/icon_512x512.png"),
    headTag.canonical(origin),
  ]);
