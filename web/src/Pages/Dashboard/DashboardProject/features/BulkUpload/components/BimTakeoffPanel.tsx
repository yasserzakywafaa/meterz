import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AggregatedBoqResult, BimTakeoff, CrossCheckRow } from "src/shared/types/bulkUpload";

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: d }) : "–");

/** Variance worth a look: more than 10% either way, or present on one side only. */
const flagged = (r: CrossCheckRow) => r.diffPct === null || Math.abs(r.diffPct) > 10;

const CrossCheckTable = ({ rows }: { rows: CrossCheckRow[] }) => {
  const { t } = useTranslation("dashboard");
  return (
    <TableContainer sx={{ mt: 1, overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{t("bulkUpload.bim.item")}</TableCell>
            <TableCell align="right">{t("bulkUpload.bim.model")}</TableCell>
            <TableCell align="right">{t("bulkUpload.bim.drawings")}</TableCell>
            <TableCell align="right">{t("bulkUpload.bim.variance")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => {
            const total = r.item.startsWith("Total");
            const sx = total ? { fontWeight: 700 } : undefined;
            return (
              <TableRow key={r.item}>
                <TableCell sx={sx}>{r.item}</TableCell>
                <TableCell align="right" sx={sx}>
                  {r.model ? `${fmt(r.model)} ${r.unit}` : "–"}
                </TableCell>
                <TableCell align="right" sx={sx}>
                  {r.drawings ? `${fmt(r.drawings)} ${r.unit}` : "–"}
                </TableCell>
                <TableCell align="right">
                  {r.diffPct === null ? (
                    <Chip size="small" color="info" variant="outlined" label={t("bulkUpload.bim.modelOnly")} />
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: total ? 700 : 400 }}
                      color={flagged(r) ? "warning.main" : "text.primary"}
                    >
                      {r.diffPct > 0 ? "+" : ""}
                      {fmt(r.diffPct, 1)}%
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

const ModelLines = ({ m }: { m: BimTakeoff }) => {
  const { t } = useTranslation("dashboard");
  return (
    <TableContainer sx={{ mt: 1, overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{t("bulkUpload.hybrid.element")}</TableCell>
            <TableCell align="right">{t("bulkUpload.hybrid.concrete")}</TableCell>
            <TableCell align="right">{t("bulkUpload.hybrid.steel")}</TableCell>
            <TableCell>{t("bulkUpload.hybrid.basis")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {m.lines.map((l, i) => (
            <TableRow key={`${l.description}-${i}`}>
              <TableCell>
                {l.description}
                {l.warnings.length > 0 && (
                  <Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
                    {l.warnings.join("; ")}
                  </Typography>
                )}
              </TableCell>
              <TableCell align="right">
                {l.type === "slab_on_grade" ? `${fmt(l.area_m2 ?? 0)} m²` : fmt(l.concrete_m3)}
              </TableCell>
              <TableCell align="right">{l.steel_kg ? fmt(l.steel_kg / 1000, 3) : "–"}</TableCell>
              <TableCell>
                <Typography variant="caption" color="text.secondary">
                  {l.basis}
                  {l.evidence ? ` — ${l.evidence}` : ""}
                </Typography>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

/**
 * BIM model takeoff (.rvt / .ifc): what was read from the model, measured with the same rules as
 * the drawings, and, when drawings came with it, the model against the drawings group by group.
 */
const BimTakeoffPanel = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const [open, setOpen] = useState(false);
  const models = result.bim || [];

  if (!models.length) {
    return result.bimError ? (
      <Alert severity="warning" sx={{ mb: 3 }}>
        {t("bulkUpload.bim.failed", { error: result.bimError })}
      </Alert>
    ) : null;
  }
  const rows = result.crossCheck || [];
  const withDrawings = rows.some((r) => r.drawings > 0);

  return (
    <Paper elevation={0} sx={{ p: 2.5, mb: 3, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {withDrawings ? t("bulkUpload.bim.titleCompare") : t("bulkUpload.bim.title")}
          </Typography>
          {models.map((m) => (
            <Typography key={m.file} variant="body2" color="text.secondary">
              {t("bulkUpload.bim.source", {
                file: m.file,
                format: m.format === "rvt" ? `Revit ${m.source.revit_version ?? ""}`.trim() : `IFC ${m.source.schema ?? ""}`.trim(),
                count: Object.entries(m.counts)
                  .filter(([k]) => k !== "excluded")
                  .reduce((s, [, n]) => s + n, 0),
                concrete: fmt(m.totals.concrete_m3),
              })}
            </Typography>
          ))}
        </Box>
        <Button size="small" onClick={() => setOpen((o) => !o)} endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}>
          {open ? t("bulkUpload.hybrid.hide") : t("bulkUpload.hybrid.show")}
        </Button>
      </Box>

      {withDrawings && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {t("bulkUpload.bim.compareHint")}
          </Typography>
          <CrossCheckTable rows={rows} />
        </Box>
      )}

      {models.flatMap((m) => m.warnings).length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {models.flatMap((m) => m.warnings).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Collapse in={open}>
        {models.map((m) => (
          <Box key={m.file} sx={{ mt: 2 }}>
            <Typography variant="subtitle2">{m.file}</Typography>
            <ModelLines m={m} />
            {m.missing.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                {m.missing.join("; ")}
              </Typography>
            )}
            {m.excluded.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                {t("bulkUpload.bim.excluded", { count: m.excluded.length })}{" "}
                {[...new Set(m.excluded.map((x) => `${x.tag}: ${x.note}`))].join("; ")}
              </Typography>
            )}
          </Box>
        ))}
      </Collapse>
    </Paper>
  );
};

export default BimTakeoffPanel;
