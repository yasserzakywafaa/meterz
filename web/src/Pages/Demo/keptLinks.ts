import type { ShareRow } from "src/shared/types/share";

/** The links a visitor made, kept in this browser with the key that stops each: there is no account to keep them in. */
export type KeptLink = ShareRow & { stopKey: string };
const KEY = "meterz-demo-links";
const MOST = 20;

export const readLinks = (): KeptLink[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as KeptLink[];
    return Array.isArray(kept) ? kept.filter((l) => typeof l?.id === "string" && Date.parse(l.expiresAt) > Date.now()) : [];
  } catch {
    return [];
  }
};
export const writeLinks = (links: KeptLink[]): KeptLink[] => {
  try {
    localStorage.setItem(KEY, JSON.stringify(links.slice(0, MOST)));
  } catch {
    // no storage in this browser: the link works, but it cannot be listed here again
  }
  return links;
};
