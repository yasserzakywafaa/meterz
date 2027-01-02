import SearchIcon from "@mui/icons-material/Search";
import { Alert, Box, Button, InputAdornment, TextField, useMediaQuery, useTheme } from "@mui/material";
import { DataGrid, type DataGridProps, type GridColDef, type GridValidRowModel } from "@mui/x-data-grid";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { dataGridStyle } from "src/application/shared/themes";
import { useGridText } from "src/shared/hooks/useGridText";
import type { ListQuery } from "./useListQuery";

interface ServerGridProps<R extends GridValidRowModel> {
  label: string;
  rows: R[];
  columns: GridColDef<R>[];
  total: number;
  loading: boolean;
  failed?: boolean;
  onRetry?: () => void;
  query: ListQuery;
  onQuery: (change: Partial<ListQuery>) => void;
  /** what the search looks in; left out: no search */
  search?: string;
  empty: string;
  /** the columns a phone shows; the others open from the column menu */
  phone: string[];
  slots?: DataGridProps["slots"];
}

/** A list whose pages, order and search come from the server. A column can be sorted only when it says so. */
const ServerGrid = <R extends GridValidRowModel>({ label, rows, columns, total, loading, failed, onRetry, query, onQuery, search, empty, phone, slots }: ServerGridProps<R>) => {
  const { t } = useTranslation("dashboard");
  const localeText = useGridText();
  const narrow = useMediaQuery(useTheme().breakpoints.down("md"), { noSsr: true });
  const [typed, setTyped] = useState(query.q);
  // the same list as long as the order is the same: a new one sends the grid back to its first page
  const order = useMemo(() => (query.sort ? [{ field: query.sort, sort: query.order }] : []), [query.sort, query.order]);
  const visible = useMemo(() => (narrow ? Object.fromEntries(columns.map((c) => [c.field, phone.includes(c.field)])) : {}), [narrow, columns, phone]);

  useEffect(() => {
    if (typed === query.q) return;
    const wait = setTimeout(() => onQuery({ q: typed }), 300);
    return () => clearTimeout(wait);
  }, [typed]);

  return (
    <>
      {search && (
        <TextField
          type="search"
          size="small"
          label={search}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          sx={{ mb: 2, width: { xs: "100%", sm: 360 } }}
          slotProps={{ htmlInput: { maxLength: 100 }, input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
        />
      )}
      {failed && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button size="small" color="inherit" onClick={onRetry}>{t("admin.retry")}</Button>}>
          {t("admin.loadFailed")}
        </Alert>
      )}
      <Box sx={{ width: "100%", minWidth: 0 }}>
        <DataGrid<R>
          key={narrow ? "narrow" : "wide"}
          aria-label={label}
          rows={failed ? [] : rows}
          columns={columns.map((c) => ({ sortable: false, display: "flex", flex: 1, ...c }))}
          initialState={{ columns: { columnVisibilityModel: visible } }}
          slots={slots}
          paginationMode="server"
          sortingMode="server"
          disableColumnFilter
          // until the first answer, room for the page in the address: the grid leaves a page that it thinks is empty
          rowCount={total || (loading ? query.page * query.size : 0)}
          paginationModel={{ page: query.page - 1, pageSize: query.size }}
          onPaginationModelChange={({ page, pageSize }) => onQuery({ page: pageSize === query.size ? page + 1 : 1, size: pageSize })}
          sortModel={order}
          sortingOrder={["desc", "asc", null]}
          onSortModelChange={([by]) => onQuery({ sort: by?.field ?? "", order: by?.sort ?? "desc" })}
          pageSizeOptions={[10, 20, 50, 100]}
          disableRowSelectionOnClick
          disableColumnResize
          loading={loading}
          localeText={{ ...localeText, noRowsLabel: empty }}
          sx={(theme) => ({ ...dataGridStyle(theme), minHeight: rows.length ? undefined : 240 })}
        />
      </Box>
    </>
  );
};

export default ServerGrid;
