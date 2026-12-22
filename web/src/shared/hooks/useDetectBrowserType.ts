import { useDetectBrowserType as detectBrowserType } from "@yasserzakywafaa/client-core/web";
import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

export { BrowsersEnum } from "@yasserzakywafaa/client-core/web";

type BrowserType = ReturnType<typeof detectBrowserType>;

/** No browser or OS while prerendering and hydrating (reads navigator). */
const PRERENDER_BROWSER_TYPE: BrowserType = {
  BROWSER: {
    Chrome: false,
    Opera: false,
    OPR: false,
    Safari: false,
    Edge: false,
    Firefox: false,
    MSIE: false,
  },
  isInStandaloneMode: false,
  isAndroid: false,
  isIos: false,
  isMacOs: false,
  isWindows: false,
};

/**
 * client-core's useDetectBrowserType, safe to prerender and hydrate. It is a
 * plain function of navigator (no hooks inside), so it runs only once hydrated.
 */
export const useDetectBrowserType = (): BrowserType =>
  useHydrated() ? detectBrowserType() : PRERENDER_BROWSER_TYPE;
