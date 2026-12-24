import { elementColorOf } from "src/shared/utils/elementOf";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  LinearProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { AnimatedNumber } from "@yasserzakywafaa/client-core/web/motion";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import axios from "src/application/shared/axiosConfig";
import { isAxiosError } from "axios";
import { useRef, useState } from "react";
import END_POINTS from "src/application/shared/endpoints";
import { useBulkUploadContext } from "../store/Provider";
import { AggregatedBoqResult, BoqComparison } from "src/shared/types/bulkUpload";

const fmt = (v: number, d = 2) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

const Stat = ({ label, value, digits = 2, unit, hint, strong }: { label: string; value: number | null; digits?: number; unit: string; hint?: string; strong?: boolean }) => (
  <Paper
    variant="outlined"
    sx={{ p: 2.5, flex: "1 1 200px", minWidth: 0, borderColor: strong ? "primary.main" : "divider" }}
  >
    <Typography variant="body2" color="textSecondary">
      {label}
    </Typography>
    <Typography sx={{ fontSize: strong ? 34 : 28, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>
      {value != null ? <AnimatedNumber value={value} format={(v) => fmt(v, digits)} animateOnMount /> : "–"}{" "}
      <Typography component="span" sx={{ fontSize: 16, fontWeight: 500, color: "text.secondary" }}>{unit}</Typography>
    </Typography>
    {hint && (
      <Typography variant="caption" color="textSecondary">
        {hint}
      </Typography>
    )}
  </Paper>
);

const variance = (pct: number | null) => {
  if (pct == null) return { label: "only in one", color: "default" as const };
  const a = Math.abs(pct);
  return { label: `${pct > 0 ? "+" : ""}${pct}%`, color: a <= 5 ? ("success" as const) : a <= 15 ? ("warning" as const) : ("error" as const) };
};

/**
 * The answer first: how much steel, where it goes, by bar size, and how it compares with the client's
 * BOQ. Everything else (how each number was measured) stays in the details below.
 */
const SteelResults = ({ result }: { result: AggregatedBoqResult }) => {
  const { demo } = useBulkUploadContext();
  const steelItems = (result.mergedBoq?.items || []).filter((i) => /^t(onnes)?$/i.test(i.unit || "") && i.quantity > 0);
  const steelT = result.totalSteel.weight_tonnes;
  const concreteM3 = result.totalConcrete.volume_m3;
  const ratio = concreteM3 > 0 ? (steelT * 1000) / concreteM3 : 0;
  const maxT = Math.max(...steelItems.map((i) => i.quantity), 0.001);
  const sched = result.rebarSchedules;
  const byDia = Object.entries(sched?.by_dia || {}).filter(([, kg]) => kg > 0);

  const [cmp, setCmp] = useState<BoqComparison | null>(null);
  const [cmpFile, setCmpFile] = useState("");
  const [cmpError, setCmpError] = useState("");
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const compare = async (file: File) => {
    setLoading(true);
    setCmpError("");
    try {
      const body = new FormData();
      body.append("clientBoq", file);
      body.append("items", JSON.stringify(result.mergedBoq?.items || []));
      const { data } = await axios.post<BoqComparison>((demo ? END_POINTS.DEMO : END_POINTS.DASHBOARD).QTO.COMPARE_BOQ, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setCmp(data);
      setCmpFile(file.name);
    } catch (err) {
      setCmpError(isAxiosError(err) && err.response?.data?.message ? err.response.data.message : "The BOQ could not be read.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ mb: 3 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stat strong label="Reinforcement steel" value={steelT} unit="t" hint={sched?.total_kg ? "From the rebar schedules where they cover an element" : undefined} />
        <Stat label="Concrete" value={concreteM3} digits={1} unit="m³" hint="Reinforced concrete; blinding listed in the BOQ" />
        <Stat label="Steel per m³ of concrete" value={ratio || null} digits={0} unit="kg/m³" hint="A quick sense check: 80–150 kg/m³ is common" />
      </Box>

      {result.scheduleError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {result.scheduleError}
        </Alert>
      )}

      {steelItems.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 600, mb: 1.5 }}>
            Steel by element
          </Typography>
          <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 } }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
            <TableBody>
              {steelItems.map((i) => (
                <TableRow key={i.item_no}>
                  <TableCell sx={{ width: "32%", textTransform: "capitalize" }}>{i.description.replace(/^reinforcement steel:\s*/i, "")}</TableCell>
                  <TableCell sx={{ width: "40%" }}>
                    <LinearProgress variant="determinate" value={(i.quantity / maxT) * 100} sx={{
                        height: 8,
                        borderRadius: 0,
                        bgcolor: "action.hover",
                        "& .MuiLinearProgress-bar": { borderRadius: 0, bgcolor: elementColorOf(i.description) },
                      }} />
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                    {fmt(i.quantity)} t
                  </TableCell>
                  <TableCell align="right" sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
                    {steelT ? `${Math.round((i.quantity / steelT) * 100)}%` : ""}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {byDia.length > 0 && (
            <Box sx={{ mt: 2, display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>
              <Typography variant="body2" color="textSecondary" sx={{ marginInlineEnd: 1 }}>
                By bar size:
              </Typography>
              {byDia.map(([d, kg]) => (
                <Chip key={d} size="small" variant="outlined" label={`Ø${d}  ${fmt(kg / 1000)} t`} />
              ))}
            </Box>
          )}
          {sched && sched.lines.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 0.5 }}>
                From the rebar schedules, by floor:
              </Typography>
              <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 } }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
                <TableBody>
                  {sched.lines.map((l) => (
                    <TableRow key={`${l.group}|${l.floor}`}>
                      <TableCell>{l.group}</TableCell>
                      <TableCell>{l.floor || "–"}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        {fmt(l.kg / 1000)} t
                      </TableCell>
                      <TableCell sx={{ color: "text.secondary", fontSize: 12 }}>{l.files.join(", ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {sched.schedules
                .filter((s) => s.kind === "copy" || s.kind === "summary" || s.kind === "not_a_schedule" || s.kind === "error" || s.notes.length)
                .map((s) => (
                  <Typography key={s.file} variant="caption" color="textSecondary" sx={{ mt: 0.5, display: "block" }}>
                    {s.file}:{" "}
                    {s.kind === "copy"
                      ? `same bars as ${s.copy_of}, not counted again.`
                      : s.kind === "summary"
                        ? `a summary (${fmt(s.kg / 1000)} t), used only as a check.`
                        : s.kind === "not_a_schedule"
                          ? "not a bar list (no bar diameter column), ignored."
                          : s.notes.join("; ")}
                  </Typography>
                ))}
              {(sched.kept ?? []).map((k) => (
                <Alert key={k} severity="info" sx={{ mt: 1.5 }}>
                  {k}
                </Alert>
              ))}
              {sched.checks.map((c) => {
                const gap = c.summary_kg - c.detail_kg;
                return Math.abs(gap) > Math.max(50, 0.01 * c.summary_kg) ? (
                  <Alert key={c.summary} severity="warning" sx={{ mt: 1.5 }}>
                    {c.group}: the summary schedule {c.summary} says {fmt(c.summary_kg / 1000)} t, the detailed schedules add up to{" "}
                    {fmt(c.detail_kg / 1000)} t ({gap > 0 ? "missing" : "extra"} {fmt(Math.abs(gap) / 1000)} t). Ask the designer which is current.
                  </Alert>
                ) : null;
              })}
            </Box>
          )}
        </Paper>
      )}

      <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
          <Box sx={{ marginInlineEnd: "auto" }}>
            <Typography variant="h6" sx={{ fontWeight: 600 }}>
              Compare with the client&apos;s BOQ
            </Typography>
            <Typography variant="body2" color="textSecondary">
              Upload the BOQ you received (Excel or CSV, English or Arabic). Steel and concrete are matched element by element.
            </Typography>
          </Box>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xlsm,.csv"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) compare(f);
              e.target.value = "";
            }}
          />
          <Button
            variant={cmp ? "outlined" : "contained"}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <UploadFileIcon />}
            disabled={loading}
            onClick={() => input.current?.click()}
          >
            {cmp ? "Use another BOQ" : "Upload client BOQ"}
          </Button>
        </Box>
        {cmpError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {cmpError}
          </Alert>
        )}
        {cmp && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
              {cmpFile} · sheet &ldquo;{cmp.sheet}&rdquo; · {cmp.readRows} priced rows read
            </Typography>
            <TableContainer>
              <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 } }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Item</TableCell>
                    <TableCell align="right">Meterz</TableCell>
                    <TableCell align="right">Client BOQ</TableCell>
                    <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>Difference</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {cmp.rows.map((r) => {
                    const v = variance(r.diffPct);
                    return (
                      <TableRow key={`${r.kind}|${r.group}`}>
                        <TableCell>
                          {r.kind === "steel" ? "Steel" : "Concrete"}: {r.group.toLowerCase()}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                          {fmt(r.ours)} {r.unit}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                          {r.client ? `${fmt(r.client)} ${r.unit}` : "–"}
                        </TableCell>
                        <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" }, fontVariantNumeric: "tabular-nums" }}>
                          {r.diff > 0 ? "+" : ""}
                          {fmt(r.diff)} {r.unit}
                        </TableCell>
                        <TableCell align="right">
                          <Chip size="small" color={v.color} label={v.label} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow sx={{ "& td": { fontWeight: 700 } }}>
                    <TableCell>Total steel</TableCell>
                    <TableCell align="right">{fmt(cmp.totals.steel.ours)} t</TableCell>
                    <TableCell align="right">{fmt(cmp.totals.steel.client)} t</TableCell>
                    <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{fmt(cmp.totals.steel.ours - cmp.totals.steel.client)} t</TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
            {cmp.unassigned.length > 0 && (
              <Typography variant="caption" color="textSecondary" sx={{ mt: 1, display: "block" }}>
                {cmp.unassigned.length} client row(s) name no element (rows {cmp.unassigned.slice(0, 8).map((u) => u.row).join(", ")}
                {cmp.unassigned.length > 8 ? "…" : ""}): listed under &ldquo;other&rdquo;.
              </Typography>
            )}
          </Box>
        )}
      </Paper>
    </Box>
  );
};

export default SteelResults;
