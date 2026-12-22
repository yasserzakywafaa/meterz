import { useDeviceSize as useLiveDeviceSize } from "@yasserzakywafaa/client-core/web";
import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

/**
 * The screen size the pages are prerendered at (desktop, as the old
 * 1280×800 prerender browser). Hydration renders this too, so the HTML
 * matches; the real size follows right after.
 */
const PRERENDER_DEVICE_SIZE = {
  isDesktop: true,
  isTablet: false,
  isMobile: false,
  isSmallMobile: false,
};

/** client-core's useDeviceSize, safe to prerender and hydrate. */
const useDeviceSize = () => {
  const live = useLiveDeviceSize();
  return useHydrated() ? live : PRERENDER_DEVICE_SIZE;
};

export default useDeviceSize;
