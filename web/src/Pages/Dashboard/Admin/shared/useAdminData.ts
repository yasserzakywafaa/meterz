import { useCallback, useEffect, useState } from "react";

import axios from "src/application/shared/axiosConfig";
import type { AdminPage } from "src/shared/types/admin";
import { asRequest, type ListQuery } from "./useListQuery";

/** Reads an address of the admin API, and again when it or its parameters change. An answer that was overtaken is dropped. */
export const useAdminData = <T>(url: string, params?: object) => {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<"gone" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const asked = JSON.stringify(params ?? {});
  useEffect(() => {
    const overtaken = new AbortController();
    setLoading(true);
    setFailed(null);
    axios
      .get<T>(url, { params: JSON.parse(asked), signal: overtaken.signal })
      .then((answer) => setData(answer.data))
      .catch((error) => {
        if (overtaken.signal.aborted) return;
        console.error("Admin:", error);
        setFailed(axios.isAxiosError(error) && error.response?.status === 404 ? "gone" : "failed");
      })
      .finally(() => !overtaken.signal.aborted && setLoading(false));
    return () => overtaken.abort();
  }, [url, asked, attempt]);
  return { data, loading, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};

export const useAdminList = <T>(url: string, query: ListQuery) => useAdminData<AdminPage<T>>(url, asRequest(query));
