import type { TakeoffKind } from "./progress";

export type RememberedJobs = Partial<Record<TakeoffKind, string>>;

/** What the browser kept. Until January 2027 it was the id of a PDF takeoff alone. */
export const readJobs = (kept: string | null): RememberedJobs => {
  if (!kept) return {};
  if (!kept.startsWith("{")) return { pdf: kept };
  try {
    return JSON.parse(kept);
  } catch {
    return {};
  }
};

/** The ids of the takeoffs started in this browser, one of each kind. Without storage nothing is found after a reload. */
export const rememberedJobs = (key: string): RememberedJobs => {
  try {
    return readJobs(localStorage.getItem(key));
  } catch {
    return {};
  }
};

export const rememberJob = (key: string, kind: TakeoffKind, jobId: string | null): void => {
  const { [kind]: _, ...others } = rememberedJobs(key);
  const jobs: RememberedJobs = jobId ? { ...others, [kind]: jobId } : others;
  try {
    if (Object.keys(jobs).length) localStorage.setItem(key, JSON.stringify(jobs));
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked */
  }
};
