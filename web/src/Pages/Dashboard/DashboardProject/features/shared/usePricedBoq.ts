import { useEffect, useState } from "react";

import axios from "src/application/shared/axiosConfig";
import type { BoqItem } from "src/shared/types/boq";
import type { PricedBoq } from "./boqPrices";

export interface PricedBoqState extends Partial<PricedBoq> {
  items: BoqItem[];
  status: "loading" | "ready" | "failed";
}

/** The BOQ at today's market prices. Until they are there, and when they cannot be read, it is the BOQ without prices. */
export const usePricedBoq = (url: string, items: BoqItem[], country: string): PricedBoqState => {
  const [answer, setAnswer] = useState<{ of: BoqItem[]; country: string; boq: PricedBoq | null } | null>(null);
  useEffect(() => {
    if (!items.length) return;
    const stop = new AbortController();
    axios
      .post<PricedBoq>(url, { items, country }, { signal: stop.signal })
      .then(({ data }) => setAnswer({ of: items, country, boq: data }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        console.error("Market prices:", error);
        setAnswer({ of: items, country, boq: null });
      });
    return () => stop.abort();
  }, [url, items, country]);

  const countries = answer?.boq?.countries;
  if (answer?.of !== items || answer.country !== country) return { items, countries, status: "loading" };
  return answer.boq ? { ...answer.boq, status: "ready" } : { items, status: "failed" };
};
