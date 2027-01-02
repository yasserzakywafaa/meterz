import { useEffect, useState } from "react";
import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { ShareRow } from "src/shared/types/share";

/** The reader's own links that still work. Without an answer the list stays empty: it is never the reason for the page. */
export const useShares = () => {
  const [shares, setShares] = useState<ShareRow[]>([]);
  useEffect(() => {
    axios
      .get<{ shares: ShareRow[] }>(END_POINTS.DASHBOARD.QTO.SHARES)
      .then(({ data }) => setShares(data.shares))
      .catch((error) => console.error("Shared links:", error));
  }, []);
  return [shares, setShares] as const;
};
