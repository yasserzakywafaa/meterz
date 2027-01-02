import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { ResultLinks } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import type { ShareRow } from "src/shared/types/share";

/** The links a visitor made, kept in this browser with the key that stops each: there is no account to keep them in. */
type KeptLink = ShareRow & { stopKey: string };
const KEY = "meterz-demo-links";
const MOST = 20;

const read = (): KeptLink[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as KeptLink[];
    return Array.isArray(kept) ? kept.filter((l) => typeof l?.id === "string" && Date.parse(l.expiresAt) > Date.now()) : [];
  } catch {
    return [];
  }
};
const write = (links: KeptLink[]): KeptLink[] => {
  try {
    localStorage.setItem(KEY, JSON.stringify(links.slice(0, MOST)));
  } catch {
    // no storage in this browser: the link works, but it cannot be listed here again
  }
  return links;
};

export const demoLinks: ResultLinks = {
  mine: read,
  make: async (request) => {
    const { data } = await axios.post<KeptLink>(END_POINTS.DEMO.LINKS, request);
    write([data, ...read()]);
    return data;
  },
  stop: async (id) => {
    const link = read().find((l) => l.id === id);
    try {
      if (link) await axios.delete(END_POINTS.DEMO.LINK(id), { data: { stopKey: link.stopKey } });
    } catch (error) {
      // over, or stopped in another tab: gone all the same
      if (!(axios.isAxiosError(error) && error.response?.status === 404)) throw error;
    }
    return write(read().filter((l) => l.id !== id));
  },
};
