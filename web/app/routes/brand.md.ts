import { brandMarkdown } from "src/Pages/Brand/brandMarkdown";
import { resolveAppUrl } from "src/application/shared/buildEnv";

/** /brand.md: the brand guidelines as text, for AI tools and anyone who prefers it. Same data as /brand. */
export function loader() {
  return new Response(brandMarkdown(resolveAppUrl(import.meta.env)), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=86400",
    },
  });
}
