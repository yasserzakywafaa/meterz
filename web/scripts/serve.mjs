// Serves a production build locally, the way it runs when deployed:
// prerendered files first, then the server render (blog, sitemap); a static
// (on-prem) build gets the SPA shell for other paths.
import { serveBuild } from "@yasserzakywafaa/client-core/web/framework/serve";

await serveBuild();
