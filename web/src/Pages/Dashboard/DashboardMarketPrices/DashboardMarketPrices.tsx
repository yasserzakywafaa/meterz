import { Alert, Box, Chip, CircularProgress, Link, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography } from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import EmbeddablePage from "src/Pages/Dashboard/shared/EmbeddablePage";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import HistoryChart from "./HistoryChart";
import type { ListResponse, Price } from "./types";
import { usePriceFormat } from "./usePriceFormat";

const COUNTRY_KEY = "meterz.marketPrices.country";
const readCountry = () => {
  try {
    return localStorage.getItem(COUNTRY_KEY) || "EG";
  } catch {
    return "EG";
  }
};

/** Public prices per country. Also a tab of the admin settings (`embedded`). */
const DashboardMarketPrices = ({ embedded }: { embedded?: boolean }) => {
  const { t, i18n } = useTranslation("dashboard");
  const { money, percent, day, country: countryName, unitLabel } = usePriceFormat();
  const moment = useDateTimeFormat();
  const [country, setCountry] = useState(readCountry);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"" | "loadFailed" | "searchFailed" | "updateFailed">("");
  const [info, setInfo] = useState<{ key: "skipped" | "found"; count?: number } | null>(null);
  const [selected, setSelected] = useState<string>("rebar");
  const [history, setHistory] = useState<Price[]>([]);

  const load = useCallback(async (code: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get<ListResponse>(END_POINTS.DASHBOARD.MARKET_PRICES.LIST, { params: { country: code } });
      setData(res.data);
    } catch {
      setError("loadFailed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(country);
    try {
      localStorage.setItem(COUNTRY_KEY, country);
    } catch {
      /* per-viewer convenience only */
    }
  }, [country, load]);

  useEffect(() => {
    let live = true;
    axios
      .get<{ history: Price[] }>(END_POINTS.DASHBOARD.MARKET_PRICES.HISTORY, {
        params: { country, material: selected, days: 365 },
      })
      .then((res) => live && setHistory(res.data.history))
      .catch(() => live && setHistory([]));
    return () => {
      live = false;
    };
  }, [country, selected, data?.lastFetch]);

  const refresh = async () => {
    setRefreshing(true);
    setInfo(null);
    setError("");
    try {
      const res = await axios.post(END_POINTS.DASHBOARD.MARKET_PRICES.REFRESH, { country });
      if (res.data.status === "skipped")
        setInfo({ key: "skipped" });
      else if (res.data.status !== "failed") setInfo({ key: "found", count: res.data.quotes });
      await load(country);
      if (res.data.status === "failed") setError("searchFailed");
      return res.data.status !== "failed" && res.data.status !== "skipped";
    } catch {
      setError("updateFailed");
      return false;
    } finally {
      setRefreshing(false);
    }
  };

  const current = data?.countries.find((c) => c.code === country);
  const rows = useMemo(() => {
    if (!data) return [];
    const order = new Map(data.materials.map((m, i) => [m.id, i]));
    return [...data.prices].sort(
      (a, b) => (order.get(a.material)! - order.get(b.material)!) || a.region.localeCompare(b.region),
    );
  }, [data]);
  /** the name in the reader's language; a material this page does not know yet keeps the one of the server */
  const materialName = (id: string) => (i18n.exists(`dashboard:marketPrices.materials.${id}`) ? t(`marketPrices.materials.${id}`) : (data?.materials.find((m) => m.id === id)?.name ?? id));
  const selectedRow = rows.find((r) => r.material === selected && !r.region) ?? rows.find((r) => r.material === selected);
  const nationalHistory = history.filter((h) => h.region === (selectedRow?.region ?? ""));

  return (
    <EmbeddablePage
      title={t("marketPrices.title")}
      intro={t("marketPrices.intro")}
      embedded={embedded}
      actions={
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", width: { xs: "100%", sm: "auto" } }}>
          <TextField
            select
            size="small"
            label={t("marketPrices.country")}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            sx={{ minWidth: { xs: 0, sm: 200 }, flex: "1 1 auto" }}
          >
            {(data?.countries.map((c) => c.code) ?? [country]).map((code) => (
              <MenuItem key={code} value={code}>
                {countryName(code)}
              </MenuItem>
            ))}
          </TextField>
          <ActionButton variant="outlined" startIcon={<RefreshIcon />} onClick={refresh}>
            {t(refreshing ? "marketPrices.searching" : "marketPrices.update")}
          </ActionButton>
        </Box>
      }
    >
      <Box sx={{ height: 16 }} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{t(`marketPrices.${error}`)}</Alert>}
      {data?.lastFetchFailed && !refreshing && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("marketPrices.lastFailed")} {data.prices.length > 0 && t("marketPrices.olderPrices")}
        </Alert>
      )}
      {info && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setInfo(null)}>{t(`marketPrices.${info.key}`, { count: info.count ?? 0 })}</Alert>}

      <Paper variant="outlined" sx={{ mb: 3 }}>
        {loading && !data ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <CircularProgress />
          </Box>
        ) : rows.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              {t("marketPrices.none", { country: countryName(country) })}
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t("marketPrices.noneHint")}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t("marketPrices.material")}</TableCell>
                  <TableCell align="right">{t("marketPrices.price")}</TableCell>
                  <TableCell align="right">{t("marketPrices.change")}</TableCell>
                  <TableCell>{t("marketPrices.source")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((p) => (
                  <TableRow
                    key={`${p.material}|${p.region}`}
                    hover
                    selected={p.material === selected}
                    onClick={() => setSelected(p.material)}
                    sx={{ cursor: "pointer" }}
                  >
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {materialName(p.material)}
                        {p.region ? ` · ${p.region}` : ""}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {p.note && <bdi>{p.note}</bdi>}
                        {p.note && p.basis !== "other" && " · "}
                        {p.basis !== "other" && t(`marketPrices.basis.${p.basis}`)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {money(p.price)} {p.currency}/{unitLabel(p.unit)}
                        {p.suspect && (
                          <Tooltip title={t("marketPrices.suspect")}>
                            <WarningAmberIcon fontSize="inherit" color="warning" sx={{ marginInlineStart: 0.5, verticalAlign: "-2px" }} />
                          </Tooltip>
                        )}
                      </Typography>
                      {p.low != null && p.high != null && (
                        <Typography variant="caption" color="textSecondary">
                          {money(p.low)} – {money(p.high)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">
                      {p.changePct == null ? (
                        <Typography variant="caption" color="textSecondary">–</Typography>
                      ) : (
                        <Chip
                          size="small"
                          variant="outlined"
                          label={percent(p.changePct)}
                          title={p.previous ? t("marketPrices.before", { price: money(p.previous.price), date: day(p.previous.day) }) : undefined}
                        />
                      )}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Link href={p.sourceUrl} target="_blank" rel="noopener noreferrer" variant="body2" onClick={(e) => e.stopPropagation()}>
                        <bdi>{p.sourceName}</bdi>
                      </Link>
                      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
                        {t("marketPrices.published", { date: day(p.publishedOn) })}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {selectedRow && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
            {t("marketPrices.lastYear", { name: `${materialName(selected)}${selectedRow.region ? ` · ${selectedRow.region}` : ""}`, unit: `${selectedRow.currency}/${unitLabel(selectedRow.unit)}` })}
          </Typography>
          <HistoryChart points={nationalHistory} currency={selectedRow.currency} unit={selectedRow.unit} />
        </Paper>
      )}

      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
        {data?.lastFetch && `${t("marketPrices.searched", { date: moment(data.lastFetch) })} `}
        {t("marketPrices.guide")}
        {!!current?.sources.length && (
          <>
            {" "}
            {t("marketPrices.preferred")} <bdi>{current.sources.map((s) => s.name).join(", ")}</bdi>
          </>
        )}
      </Typography>
    </EmbeddablePage>
  );
};

export default DashboardMarketPrices;
