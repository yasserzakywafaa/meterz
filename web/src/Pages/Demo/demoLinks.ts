import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { ResultLinks } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import { readLinks, writeLinks, type KeptLink } from "./keptLinks";

export const demoLinks: ResultLinks = {
  mine: readLinks,
  make: async (request) => {
    const { data } = await axios.post<KeptLink>(END_POINTS.DEMO.LINKS, request);
    writeLinks([data, ...readLinks()]);
    return data;
  },
  stop: async (id) => {
    const link = readLinks().find((l) => l.id === id);
    try {
      if (link) await axios.delete(END_POINTS.DEMO.LINK(id), { data: { stopKey: link.stopKey } });
    } catch (error) {
      // over, or stopped in another tab: gone all the same
      if (!(axios.isAxiosError(error) && error.response?.status === 404)) throw error;
    }
    return writeLinks(readLinks().filter((l) => l.id !== id));
  },
};
