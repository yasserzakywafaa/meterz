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
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import { AggregatedBoqResult, BoqComparison } from "src/shared/types/bulkUpload";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { concreteState } from "../resultFacts";
import ConcreteLabel from "./ConcreteLabel";
import PartialLabel from "../PdfReviewStep/steel/PartialLabel";

const Stat = ({ label, value, digits = 2, unit, hint, strong }: { label: string; value: number | null; digits?: number; unit: string; hint?: React.ReactNode; strong?: boolean }) => {
  const fmt = useNumberFormat(digits);
  return (
  <Paper
    variant="outlined"
    sx={{ p: 2.5, flex: "1 1 200px", minWidth: 0, borderColor: strong ? "primary.main" : "divider" }}
  >
    <Typography variant="body2" color="textSecondary">
      {label}
    </Typography>
    <Typography sx={{ fontSize: strong ? 34 : 28, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>
      {value != null ? <AnimatedNumber value={value} format={fmt} animateOnMount /> : "–"}{" "}
      <Typography component="span" sx={{ fontSize: 16, fontWeight: 500, color: "text.secondary" }}>{unit}</Typography>
    </Typography>
    {hint && (
      <Typography variant="caption" color="textSecondary" component="div">
        {hint}
      </Typography>
    )}
  </Paper>
  );
};

const variance = (pct: number | null) => {
  if (pct == null) return { label: null, color: "default" as const };
  const a = Math.abs(pct);
  return { label: `${pct > 0 ? "+" : ""}${pct}%`, color: a <= 5 ? ("success" as const) : a <= 15 ? ("warning" as const) : ("error" as const) };
};

/**
 * The answer first: how much steel, where it goes, by bar size, and how it compares with the client's
 * BOQ. Everything else (how each number was measured) stays in the details below.
 */
const SteelResults = ({ result }: { result: AggregatedBoqResult }) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { connection, store } = useBulkUploadContext();
  const { pdfTakeoff } = store.state;
  const groupName = (g: string) => String(t(`bulkUpload.steelResults.group.${g}` as never, { defaultValue: g.toLowerCase() } as never));
  const steelItems = (result.mergedBoq?.items || []).filter((i) => /^t(onnes)?$/i.test(i.unit || "") && i.quantity > 0);
  /** "Reinforcement steel: tie beams (partial)" → the element in the reader's language */
  const elementName = (description: string) => {
    const [, name, partial] = /^reinforcement steel:\s*(.*?)\s*(\(partial\))?$/i.exec(description) ?? [];
    const key = name?.toLowerCase().replace(/s$/, "").replace(" ", "_");
    if (!key || !i18n.exists(`bulkUpload.steel.element.${key}`, { ns: "dashboard" })) return <bdi>{name ?? description}</bdi>;
    return `${t(`bulkUpload.steel.element.${key}` as never)}${partial ? ` (${t("bulkUpload.steel.partialShort")})` : ""}`;
  };
  const steelT = result.totalSteel.weight_tonnes;
  const concreteM3 = result.totalConcrete.volume_m3;
  const ratio = concreteM3 > 0 ? (steelT * 1000) / concreteM3 : 0;
  // a provisional rate stands in the BOQ, but not in the steel total
  const counted = steelItems.filter((i) => !/provisional/i.test(i.description));
  const share = roundToTotal(counted.map((i) => (steelT ? (i.quantity / steelT) * 100 : 0)), 100, 0);
  const ratioPartial = !!result.steel?.partial || !!concreteState(result, pdfTakeoff)?.partial;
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
      const { data } = await axios.post<BoqComparison>(connection.endpoints.COMPARE_BOQ, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setCmp(data);
      setCmpFile(file.name);
    } catch (err) {
      setCmpError(isAxiosError(err) && err.response?.data?.message ? err.response.data.message : t("bulkUpload.steelResults.unreadable"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ mb: 3 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stat strong label={t("bulkUpload.review.steel")} value={steelT} unit="t" hint={result.steel?.partial ? <PartialLabel steel={result.steel} /> : sched?.total_kg ? t("bulkUpload.steelResults.fromSchedules") : undefined} />
        <Stat label={t("bulkUpload.review.concrete")} value={concreteM3} unit="m³" hint={<><ConcreteLabel /><div>{t("bulkUpload.steelResults.concreteHint")}</div></>} />
        <Stat label={t("bulkUpload.steelResults.ratio")} value={ratio || null} digits={0} unit="kg/m³" hint={t(ratioPartial ? "bulkUpload.steelResults.ratioPartial" : "bulkUpload.steelResults.ratioHint")} />
      </Box>

      {result.scheduleError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {result.scheduleError}
        </Alert>
      )}

      {steelItems.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 600, mb: 1.5 }}>
            {t("bulkUpload.steelResults.byElement")}
          </Typography>
          <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end" }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
            <TableBody>
              {steelItems.map((i) => (
                <TableRow key={i.item_no}>
                  <TableCell sx={{ width: "32%", textTransform: "capitalize" }}>{elementName(i.description)}</TableCell>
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
                    {!steelT ? "" : counted.includes(i) ? `${share[counted.indexOf(i)]}%` : t("bulkUpload.steel.decide.notIn")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {byDia.length > 0 && (
            <Box sx={{ mt: 2, display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>
              <Typography variant="body2" color="textSecondary" sx={{ marginInlineEnd: 1 }}>
                {t("bulkUpload.steelResults.byDia")}
              </Typography>
              {byDia.map(([d, kg]) => (
                <Chip key={d} size="small" variant="outlined" label={`Ø${d}  ${fmt(kg / 1000)} t`} />
              ))}
            </Box>
          )}
          {sched && sched.lines.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 0.5 }}>
                {t("bulkUpload.steelResults.byFloor")}
              </Typography>
              <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end" }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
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
                      ? t("bulkUpload.steelResults.copy", { file: s.copy_of })
                      : s.kind === "summary"
                        ? t("bulkUpload.steelResults.summary", { t: fmt(s.kg / 1000) })
                        : s.kind === "not_a_schedule"
                          ? t("bulkUpload.steelResults.notSchedule")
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
                    {t(gap > 0 ? "bulkUpload.steelResults.gapMissing" : "bulkUpload.steelResults.gapExtra", {
                      group: c.group,
                      summary: c.summary,
                      a: fmt(c.summary_kg / 1000),
                      b: fmt(c.detail_kg / 1000),
                      gap: fmt(Math.abs(gap) / 1000),
                    })}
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
              {t("bulkUpload.steelResults.compare")}
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t("bulkUpload.steelResults.compareHint")}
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
            {t(cmp ? "bulkUpload.steelResults.another" : "bulkUpload.steelResults.upload")}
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
              {t("bulkUpload.steelResults.read", { file: cmpFile, sheet: cmp.sheet, count: cmp.readRows })}
            </Typography>
            {result.steel?.partial && (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                {t("bulkUpload.steelResults.partialCompare")}
              </Alert>
            )}
            <TableContainer>
              <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end" }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap" } }}>
                <TableHead>
                  <TableRow>
                    <TableCell>{t("bulkUpload.steelResults.item")}</TableCell>
                    <TableCell align="right">Meterz</TableCell>
                    <TableCell align="right">{t("bulkUpload.steelResults.client")}</TableCell>
                    <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{t("bulkUpload.steelResults.difference")}</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {cmp.rows.map((r) => {
                    const v = variance(r.diffPct);
                    return (
                      <TableRow key={`${r.kind}|${r.group}`}>
                        <TableCell>
                          {t(r.kind === "steel" ? "bulkUpload.steelResults.steelOf" : "bulkUpload.steelResults.concreteOf", { group: groupName(r.group) })}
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
                          <Chip size="small" color={v.color} label={v.label ?? t("bulkUpload.steelResults.onlyOne")} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow sx={{ "& td": { fontWeight: 700 } }}>
                    <TableCell>
                      {t("bulkUpload.steelResults.totalSteel")} <PartialLabel steel={result.steel} />
                    </TableCell>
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
                {t("bulkUpload.steelResults.unassigned", {
                  rows: `${cmp.unassigned.slice(0, 8).map((u) => u.row).join(", ")}${cmp.unassigned.length > 8 ? "…" : ""}`,
                })}
              </Typography>
            )}
          </Box>
        )}
      </Paper>
    </Box>
  );
};

export default SteelResults;
