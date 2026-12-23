import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Link,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";

interface Material {
  id: string;
  name: string;
  spec: string;
  unit: "t" | "m3";
}
interface Country {
  code: string;
  name: string;
  currency: string;
  regions: string[];
  sources: { name: string; url: string }[];
}
interface Price {
  country: string;
  material: string;
  region: string;
  price: number;
  low?: number;
  high?: number;
  currency: string;
  unit: "t" | "m3";
  basis: string;
  note?: string;
  sourceName: string;
  sourceUrl: string;
  publishedOn: string;
  day: string;
  suspect?: boolean;
  changePct?: number;
  previous?: { price: number; day: string };
}
interface ListResponse {
  countries: Country[];
  materials: Material[];
  country: string;
  lastFetch: string | null;
  lastFetchFailed?: boolean;
  prices: Price[];
}

const COUNTRY_KEY = "meterz.marketPrices.country";
const readCountry = () => {
  try {
    return localStorage.getItem(COUNTRY_KEY) || "EG";
  } catch {
    return "EG";
  }
};

const unitLabel = (u: string) => (u === "m3" ? "m³" : "t");
const money = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: n >= 100 ? 0 : 2 });

/** One series over time: line + hover crosshair with the value and date. */
const HistoryChart = ({ points, currency, unit }: { points: Price[]; currency: string; unit: string }) => {
  const theme = useTheme();
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at about its display width, so the labels keep their size on a phone.
  const isNarrow = useMediaQuery(theme.breakpoints.down("sm"));
  const W = isNarrow ? 340 : 1100;
  const H = isNarrow ? 220 : 280;
  const pad = { l: 64, r: 16, t: 16, b: 28 };
  const series = points.filter((p) => p.currency === currency);
  if (series.length < 2) {
    return (
      <Typography variant="body2" color="textSecondary">
        The chart appears once there are two days of prices. Prices are fetched once a day.
      </Typography>
    );
  }
  const xs = series.map((p) => Date.parse(p.day));
  const ys = series.map((p) => p.price);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const span = hi - lo || hi * 0.05 || 1;
  const y0 = Math.max(0, lo - span * 0.15);
  const y1 = hi + span * 0.15;
  const sx = (t: number) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ticks = [y0, (y0 + y1) / 2, y1];
  const line = series.map((p, i) => `${i ? "L" : "M"}${sx(xs[i]).toFixed(1)},${sy(p.price).toFixed(1)}`).join("");
  const color = theme.vars.palette.primary.main;
  const ink = theme.vars.palette.text.secondary;
  const grid = theme.vars.palette.divider;
  const h = hover != null ? series[hover] : null;

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const t = x0 + ((e.clientX - box.left) / box.width) * (x1 - x0);
    let best = 0;
    xs.forEach((x, i) => {
      if (Math.abs(x - t) < Math.abs(xs[best] - t)) best = i;
    });
    setHover(best);
  };

  return (
    <Box sx={{ position: "relative", width: "100%" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`Price history, ${series.length} days, from ${money(ys[0])} to ${money(ys[ys.length - 1])} ${currency} per ${unitLabel(unit)}`}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={grid} strokeWidth={1} />
            <text x={pad.l - 8} y={sy(v) + 4} textAnchor="end" fontSize={13} fill={ink}>
              {money(v)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 8} fontSize={13} fill={ink}>
          {series[0].day}
        </text>
        <text x={W - pad.r} y={H - 8} fontSize={13} fill={ink} textAnchor="end">
          {series[series.length - 1].day}
        </text>
        <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {h && (
          <g>
            <line x1={sx(xs[hover!])} x2={sx(xs[hover!])} y1={pad.t} y2={H - pad.b} stroke={ink} strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={sx(xs[hover!])} cy={sy(h.price)} r={5} fill={color} stroke={theme.vars.palette.background.paper} strokeWidth={2} />
          </g>
        )}
        <rect
          x={pad.l}
          y={pad.t}
          width={W - pad.l - pad.r}
          height={H - pad.t - pad.b}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        />
      </svg>
      {h && (
        <Paper
          elevation={3}
          sx={{
            position: "absolute",
            top: 0,
            left: `${(sx(xs[hover!]) / W) * 100}%`,
            transform: sx(xs[hover!]) > W * 0.7 ? "translateX(-105%)" : "translateX(8px)",
            px: 1.25,
            py: 0.75,
            pointerEvents: "none",
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {money(h.price)} {h.currency}/{unitLabel(h.unit)}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {h.day} · {h.sourceName}
          </Typography>
        </Paper>
      )}
    </Box>
  );
};

const DashboardMarketPrices = () => {
  const [country, setCountry] = useState(readCountry);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [selected, setSelected] = useState<string>("rebar");
  const [history, setHistory] = useState<Price[]>([]);

  const load = useCallback(async (code: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get<ListResponse>(END_POINTS.DASHBOARD.MARKET_PRICES.LIST, { params: { country: code } });
      setData(res.data);
    } catch {
      setError("Could not load prices. Please try again.");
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
    setInfo("");
    setError("");
    try {
      const res = await axios.post(END_POINTS.DASHBOARD.MARKET_PRICES.REFRESH, { country });
      if (res.data.status === "skipped")
        setInfo("Prices for this country were already searched in the last 20 hours. The daily update runs by itself.");
      else if (res.data.status === "failed") setError("The price search failed this time. The last prices are kept.");
      else setInfo(`${res.data.quotes} price(s) found.`);
      await load(country);
    } catch {
      setError("Could not update prices.");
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
  const materialName = (id: string) => data?.materials.find((m) => m.id === id)?.name ?? id;
  const selectedRow = rows.find((r) => r.material === selected && !r.region) ?? rows.find((r) => r.material === selected);
  const nationalHistory = history.filter((h) => h.region === (selectedRow?.region ?? ""));

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "flex-end", justifyContent: "space-between", mb: 2 }}>
        <Box>
          <Typography variant="h4" component="h1">
            Market prices
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Public prices of steel, concrete and cement, read from published sources once a day.
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", width: { xs: "100%", sm: "auto" } }}>
          <TextField
            select
            size="small"
            label="Country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            sx={{ minWidth: { xs: 0, sm: 200 }, flex: "1 1 auto" }}
          >
            {(data?.countries ?? [{ code: country, name: country } as Country]).map((c) => (
              <MenuItem key={c.code} value={c.code}>
                {c.name}
              </MenuItem>
            ))}
          </TextField>
          <Button
            variant="outlined"
            startIcon={refreshing ? <CircularProgress size={16} /> : <RefreshIcon />}
            disabled={refreshing}
            onClick={refresh}
          >
            {refreshing ? "Searching…" : "Update now"}
          </Button>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data?.lastFetchFailed && !refreshing && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          The latest price update for this country failed. It is tried again every 4 hours
          {data.prices.length ? "; the prices below are from the last update that worked." : "."}
        </Alert>
      )}
      {info && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setInfo("")}>{info}</Alert>}

      <Paper variant="outlined" sx={{ mb: 3 }}>
        {loading && !data ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <CircularProgress />
          </Box>
        ) : rows.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              No prices for {current?.name ?? country} yet
            </Typography>
            <Typography variant="body2" color="textSecondary">
              Prices are fetched every day. Click &ldquo;Update now&rdquo; to search for them now (about a minute).
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Material</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell align="right">Change</TableCell>
                  <TableCell>Source</TableCell>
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
                        {[p.note, p.basis !== "other" ? p.basis : ""].filter(Boolean).join(" · ")}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {money(p.price)} {p.currency}/{unitLabel(p.unit)}
                        {p.suspect && (
                          <Tooltip title="Moved more than 40% since the last price: check the source">
                            <WarningAmberIcon fontSize="inherit" color="warning" sx={{ ml: 0.5, verticalAlign: "-2px" }} />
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
                          label={`${p.changePct > 0 ? "+" : ""}${p.changePct}%`}
                          title={p.previous ? `${money(p.previous.price)} on ${p.previous.day}` : undefined}
                        />
                      )}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Link href={p.sourceUrl} target="_blank" rel="noopener noreferrer" variant="body2" onClick={(e) => e.stopPropagation()}>
                        {p.sourceName}
                      </Link>
                      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
                        published {p.publishedOn}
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
            {materialName(selected)}
            {selectedRow.region ? ` · ${selectedRow.region}` : ""}: last 12 months ({selectedRow.currency}/{unitLabel(selectedRow.unit)})
          </Typography>
          <HistoryChart points={nationalHistory} currency={selectedRow.currency} unit={selectedRow.unit} />
        </Paper>
      )}

      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
        {data?.lastFetch ? `Last searched ${new Date(data.lastFetch).toLocaleString()}. ` : ""}
        Each price links to the page it was read from. Published prices are a guide; confirm with suppliers before
        tendering.
        {current?.sources.length ? ` Preferred sources: ${current.sources.map((s) => s.name).join(", ")}.` : ""}
      </Typography>
    </Container>
  );
};

export default DashboardMarketPrices;
