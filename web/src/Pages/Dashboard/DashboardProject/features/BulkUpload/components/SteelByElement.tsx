import { percentOf } from "src/shared/utils/percentOf";
import { isolate } from "src/shared/utils/isolate";
import { elementColorOf } from "src/shared/utils/elementOf";
import { Alert, Box, Chip, LinearProgress, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { countedKg, scheduleFile, steelPartial, steelRows } from "../resultFacts";
import { useScheduleNames } from "./useScheduleNames";

/** Where the counted steel goes: by element and bar size, with assumed steel and the allowance on rows of their own below the total. */
const SteelByElement = ({ result, allowanceT }: { result: AggregatedBoqResult; /** as shown, e.g. "about 1.2 t" */ allowanceT: string | null }) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const names = useScheduleNames();
  const tonnes = (v: number) => t("bulkUpload.steel.tonnes", { v: fmt(v) });
  /** "Reinforcement steel: tie beams (partial)" → the element in the reader's language */
  const elementName = (description: string) => {
    const [, name, partial] = /^reinforcement steel:\s*(.*?)\s*(\(partial\))?$/i.exec(description) ?? [];
    const key = name?.toLowerCase().replace(/s$/, "").replace(" ", "_");
    const known = !!key && i18n.exists(`bulkUpload.steel.element.${key}`, { ns: "dashboard" });
    if (!known && (!name || names.group(name) === name) && i18n.language !== "en") return <bdi>{name ?? description}</bdi>;
    return `${known ? t(`bulkUpload.steel.element.${key}` as never) : names.group(name ?? description)}${partial ? ` (${t("bulkUpload.steel.partialShort")})` : ""}`;
  };
  /** "Reinforcement in slabs — PROVISIONAL" → the element; the heading above says that it is a rate */
  const rateName = (description: string) => {
    const name = /^reinforcement in (.+?)s?\s*—/i.exec(description)?.[1].toLowerCase().replace(" ", "_");
    if (name === "foundation") return t("bulkUpload.review.group.Foundations");
    return name && i18n.exists(`bulkUpload.steel.element.${name}`, { ns: "dashboard" }) ? t(`bulkUpload.steel.element.${name}` as never) : elementName(description);
  };
  const all = steelRows(result);
  const rows = all.filter((r) => r.share !== null);
  /** at a rate per m³, because the bars were not read: after the total, never beside what was counted */
  const rates = all.filter((r) => r.share === null);
  const countedT = rows.reduce((a, r) => a + r.t, 0);
  const maxT = Math.max(...rows.map((r) => r.t), 0.001);
  const assumedKg = result.steel?.assumed_kg ?? 0;
  const sched = result.rebarSchedules;
  const kgByDia = sched?.by_dia ?? result.steel?.by_dia ?? {};
  const byDia = Object.entries(kgByDia).filter(([, kg]) => kg > 0).sort(([a], [b]) => Number(a) - Number(b));
  const diaT = roundToTotal(byDia.map(([, kg]) => kg / 1000), byDia.reduce((a, [, kg]) => a + kg / 1000, 0));
  /** the sizes are known for what was taken off bar by bar: that may be less than the whole */
  const sizesT = byDia.reduce((a, [, kg]) => a + kg / 1000, 0);
  const allSizes = countedKg(result) !== null;
  if (!all.length) return null;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2 }}>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mb: 1.5 }}>
        {t("bulkUpload.steelResults.byElement")}
      </Typography>
      <Table size="small" sx={{ "& th, & td": { px: { xs: 0.75, sm: 2 }, textAlign: "start" }, "& .MuiTableCell-alignRight": { textAlign: "end" }, "& td.MuiTableCell-alignRight": { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" } }}>
        <TableHead>
          <TableRow>
            <TableCell colSpan={2}>{t("bulkUpload.steelResults.element")}</TableCell>
            <TableCell align="right">{t("bulkUpload.assumed.weight")}</TableCell>
            <TableCell align="right" data-share-of>{t("bulkUpload.steelResults.share")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.item.item_no}>
              <TableCell sx={{ width: "32%", "&::first-letter": { textTransform: "uppercase" } }}>{elementName(r.item.description)}</TableCell>
              <TableCell sx={{ width: "40%" }}>
                <LinearProgress
                  variant="determinate"
                  value={(r.t / maxT) * 100}
                  sx={{ height: 8, borderRadius: 0, bgcolor: "action.hover", "& .MuiLinearProgress-bar": { borderRadius: 0, bgcolor: elementColorOf(r.item.description) } }}
                />
              </TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                {tonnes(r.t)}
              </TableCell>
              <TableCell align="right" sx={{ color: "text.secondary" }}>
                {/* shares add up to 100, but something counted is never shown as 0% */}
                {`${r.share || percentOf(r.t, countedT)}%`}
              </TableCell>
            </TableRow>
          ))}
          <TableRow sx={{ "& td": { fontWeight: 700 } }}>
            <TableCell colSpan={2}>
              {t("bulkUpload.quantities.counted")}
              {steelPartial(result) && ` (${t("bulkUpload.steel.partialShort")})`}
            </TableCell>
            <TableCell align="right" data-steel-counted>
              {tonnes(result.totalSteel.weight_tonnes)}
            </TableCell>
            <TableCell align="right">{rows.length > 0 && "100%"}</TableCell>
          </TableRow>
          {assumedKg > 0 && (
            <TableRow sx={{ bgcolor: "background.default" }} data-steel-assumed={assumedKg}>
              <TableCell colSpan={2}>{t("bulkUpload.quantities.assumedRow")}</TableCell>
              <TableCell align="right">{tonnes(assumedKg / 1000)}</TableCell>
              <TableCell />
            </TableRow>
          )}
          {allowanceT && (
            <TableRow sx={{ bgcolor: "background.default" }} data-steel-allowance>
              <TableCell colSpan={2}>{t("bulkUpload.quantities.allowanceRow")}</TableCell>
              <TableCell align="right">{allowanceT}</TableCell>
              <TableCell />
            </TableRow>
          )}
          {rates.length > 0 && (
            <TableRow data-steel-rates>
              <TableCell colSpan={4} sx={{ pt: 2.5, color: "text.secondary", fontWeight: 600 }}>
                {t("bulkUpload.quantities.provisionalRow")}
              </TableCell>
            </TableRow>
          )}
          {rates.map((r) => (
            <TableRow key={r.item.item_no} sx={{ "& td": { color: "text.secondary" } }}>
              <TableCell colSpan={2}>{rateName(r.item.description)}</TableCell>
              <TableCell align="right">{tonnes(r.t)}</TableCell>
              <TableCell align="right">{t("bulkUpload.steel.decide.notIn")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {byDia.length > 0 && (
        <Box sx={{ mt: 2, display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>
          <Typography variant="body2" color="textSecondary" sx={{ marginInlineEnd: 1 }}>
            {allSizes ? t("bulkUpload.steelResults.byDia") : t("bulkUpload.steelResults.byDiaPart", { t: fmt(sizesT) })}
          </Typography>
          {byDia.map(([d], i) => (
            <Chip key={d} size="small" variant="outlined" label={`${isolate(`Ø${d}`)}  ${isolate(tonnes(diaT[i]))}`} />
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
                  <TableCell sx={{ "&::first-letter": { textTransform: "uppercase" } }}>{names.group(l.group)}</TableCell>
                  <TableCell>{l.floor ? names.floor(l.floor) : "–"}</TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {tonnes(l.kg / 1000)}
                  </TableCell>
                  <TableCell sx={{ color: "text.secondary", fontSize: 12 }}>{[...new Set(l.files.map(scheduleFile))].join(", ")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {sched.schedules
            .filter((s) => s.kind === "copy" || s.kind === "summary" || s.kind === "not_a_schedule" || s.kind === "error" || s.notes.length || s.calculated_rows)
            .map((s) => (
              <Typography key={s.file} variant="caption" color="textSecondary" sx={{ mt: 0.5, display: "block" }}>
                <bdi>{scheduleFile(s.file)}</bdi>{s.file !== scheduleFile(s.file) && ` (${names.group(s.group)})`}:{" "}
                {s.kind === "copy"
                  ? t("bulkUpload.steelResults.copy", { file: s.copy_of })
                  : s.kind === "summary"
                    ? t("bulkUpload.steelResults.summary", { t: fmt(s.kg / 1000) })
                    : s.kind === "not_a_schedule"
                      ? t("bulkUpload.steelResults.notSchedule")
                      : [s.calculated_rows && t("bulkUpload.steelResults.calculated", { count: s.calculated_rows, t: fmt((s.calculated_kg ?? 0) / 1000) }), ...s.notes].filter(Boolean).join(" ")}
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
                  group: names.group(c.group),
                  summary: c.summary,
                  a: fmt(c.summary_kg / 1000),
                  b: fmt(c.detail_kg / 1000),
                  gap: fmt(Math.abs(gap) / 1000),
                })}{" "}
                {Object.keys(c.gap_by_dia ?? {}).length > 0 &&
                  t("bulkUpload.steelResults.gapByDia", {
                    list: Object.entries(c.gap_by_dia!).map(([d, v]) => `${isolate(`Ø${d}`)} ${isolate(tonnes(v / 1000))}`).join(", "),
                  })}
              </Alert>
            ) : null;
          })}
        </Box>
      )}
    </Paper>
  );
};

export default SteelByElement;
