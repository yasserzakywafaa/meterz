import { useHydrated } from "@yasserzakywafaa/client-core/web/framework";

/**
 * The build date until hydrated, then the real date. Prerendered pages must
 * render the same markup on the first client render, so date-dependent output
 * (copyright year, seasonal links) can't read `new Date()` before hydration.
 */
export const useNow = (): Date => {
  const hydrated = useHydrated();
  return hydrated ? new Date() : new Date(__BUILD_DATE__);
};
