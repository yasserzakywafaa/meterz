import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

export interface ListQuery {
  page: number;
  size: number;
  q: string;
  sort: string;
  order: "asc" | "desc";
  /** narrowed to one workspace or one user */
  workspace: string;
  user: string;
}
const SIZES = [10, 20, 50, 100];

/** Page, search and order of a list live in its address: a reload, a bookmark and the back button keep them. */
export const useListQuery = (): [ListQuery, (change: Partial<ListQuery>) => void] => {
  const [params, setParams] = useSearchParams();
  const query = useMemo((): ListQuery => {
    const size = Number(params.get("size"));
    return {
      page: Math.max(1, Math.floor(Number(params.get("page"))) || 1),
      size: SIZES.includes(size) ? size : 10,
      q: params.get("q") ?? "",
      sort: params.get("sort") ?? "",
      order: params.get("order") === "asc" ? "asc" : "desc",
      workspace: params.get("workspace") ?? "",
      user: params.get("user") ?? "",
    };
  }, [params]);
  const change = useCallback(
    (next: Partial<ListQuery>) =>
      setParams(
        (old) => {
          const now = new URLSearchParams(old);
          // another order or search starts at the first page
          if (!("page" in next)) now.delete("page");
          for (const [key, value] of Object.entries(next)) {
            if (value === "" || (key === "page" && value === 1)) now.delete(key);
            else now.set(key, String(value));
          }
          return now;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  return [query, change];
};

/** The same as the server reads it. */
export const asRequest = ({ page, size, q, sort, order, workspace, user }: ListQuery) => ({
  pageNumber: page,
  pageSize: size,
  ...(q ? { q } : {}),
  ...(sort ? { sort, order } : {}),
  ...(workspace ? { workspaceId: workspace } : {}),
  ...(user ? { userId: user } : {}),
});
