import { BoqTable, SummaryCard } from "../../shared";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Grid,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";

import { AggregatedBoqResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import RefreshIcon from "@mui/icons-material/Refresh";
import SaveIcon from "@mui/icons-material/Save";
import { useState } from "react";
import DwgReviewPanel from "./DwgReviewPanel";
import HybridTakeoffPanel from "./HybridTakeoffPanel";
import BimTakeoffPanel from "./BimTakeoffPanel";
import { useTranslation } from "react-i18next";

// ── Confidence Report Panel ──────────────────────────────────────────────

type ConfidenceLevel = "high" | "warn" | "off";

interface ConfidenceRowProps {
  label: string;
  level: ConfidenceLevel;
  detail: string;
  tooltip?: string;
}

const LEVEL_COLOR: Record<ConfidenceLevel, string> = {
  high: "#2e7d32",
  warn: "#e65100",
  off: "#9e9e9e",
};
const LEVEL_SYMBOL: Record<ConfidenceLevel, string> = { high: "●", warn: "⚠", off: "○" };

const ConfidenceRow = ({ label, level, detail, tooltip }: ConfidenceRowProps) => (
  <Box sx={{ display: "flex", gap: 2, py: 0.5, alignItems: "flex-start" }}>
    <Typography sx={{ color: LEVEL_COLOR[level], fontWeight: 700, minWidth: 16, fontFamily: "monospace" }}>
      {LEVEL_SYMBOL[level]}
    </Typography>
    <Typography variant="body2" sx={{ minWidth: 200, fontWeight: 500 }}>
      {label}
    </Typography>
    <Tooltip title={tooltip ?? ""} placement="right">
      <Typography variant="body2" color="text.secondary">
        {detail}
      </Typography>
    </Tooltip>
  </Box>
);

const ConfidenceReport = ({ meta }: { meta: QtoConfidenceMeta }) => {
  const [open, setOpen] = useState(false);
  const isPdf = meta.source === "pdf-ai";

  const unitLevel: ConfidenceLevel =
    meta.unit_confidence === "high" ? "high" : meta.unit_confidence === "medium" ? "warn" : "warn";

  const layerLevel: ConfidenceLevel =
    (meta.auto_detected_layers ?? 0) === 0 ? "high" : "warn";

  const thickLevel: ConfidenceLevel =
    (meta.thickness_from_default ?? 0) === 0 ? "high" : "warn";

  const diaLevel: ConfidenceLevel =
    (meta.diameter_from_default_16mm ?? 0) === 0 ? "high" : "warn";

  const reclassLevel: ConfidenceLevel =
    (meta.reclassified_count ?? 0) === 0 ? "high" : "warn";

  const overlapLevel: ConfidenceLevel =
    (meta.overlap_warnings?.length ?? 0) === 0 ? "high" : "warn";

  const dedLevel: ConfidenceLevel =
    (meta.deductions_applied ?? 0) > 0 ? "high" : "off";

  const textLevel: ConfidenceLevel = meta.text_steel_pending_review
    ? "warn"
    : meta.annotation_steel
      ? "high"
      : "off";

  const hasWarnings = [isPdf ? unitLevel : "high", thickLevel, diaLevel, reclassLevel, overlapLevel].some(
    (l) => l === "warn",
  );

  return (
    <Paper
      variant="outlined"
      sx={{ mb: 3, borderColor: hasWarnings ? "warning.main" : "divider", overflow: "hidden" }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: 2.5,
          py: 1.5,
          cursor: "pointer",
          bgcolor: hasWarnings ? "warning.50" : "background.paper",
        }}
        onClick={() => setOpen((v) => !v)}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography sx={{ fontWeight: 600 }} variant="subtitle2">
            Confidence Report
          </Typography>
          {hasWarnings && (
            <Chip label="Review needed" size="small" color="warning" sx={{ fontSize: 11 }} />
          )}
        </Box>
        {open ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </Box>

      <Collapse in={open}>
        <Box sx={{ px: 2.5, pb: 2, pt: 1, borderTop: "1px solid", borderColor: "divider" }}>
          <ConfidenceRow
            label={isPdf ? "Drawing Scale" : "Unit Detection"}
            level={unitLevel}
            detail={`${meta.unit_confidence?.toUpperCase() ?? "unknown"}`}
            tooltip={
              isPdf
                ? "HIGH = stated scale matches a written dimension or was confirmed by you."
                : undefined
            }
          />
          <ConfidenceRow
            label={isPdf ? "Element Labelling" : "Layer Classification"}
            level={layerLevel}
            detail={
              isPdf
                ? `${meta.user_mapped_layers ?? 0} reviewed/edited, ${meta.auto_detected_layers ?? 0} labelled by AI`
                : `${meta.user_mapped_layers ?? 0} user-mapped, ${meta.auto_detected_layers ?? 0} auto-detected`
            }
          />
          <ConfidenceRow
            label="Concrete Thickness"
            level={thickLevel}
            detail={`${meta.thickness_from_user_override ?? 0} confirmed, ${meta.thickness_from_layer_name ?? 0} from ${isPdf ? "drawing notes" : "layer name"}, ${meta.thickness_from_default ?? 0} default`}
            tooltip={
              (meta.thickness_from_default ?? 0) > 0
                ? isPdf
                  ? "Some elements used a default thickness. Enter it in the review step."
                  : "Some elements used default thickness. Confirm via layer mapping."
                : undefined
            }
          />
          {!isPdf && (<>
          <ConfidenceRow
            label="Steel Diameter"
            level={diaLevel}
            detail={`${meta.diameter_from_user_override ?? 0} confirmed, ${meta.diameter_from_layer_name ?? 0} from layer name, ${meta.diameter_from_default_16mm ?? 0} × 16mm default`}
            tooltip={
              (meta.diameter_from_default_16mm ?? 0) > 0
                ? "Some steel elements used the 16mm fallback. Confirm in layer mapping."
                : undefined
            }
          />
          <ConfidenceRow
            label="Auto-Reclassified"
            level={reclassLevel}
            detail={`${meta.reclassified_count ?? 0} entities`}
            tooltip="Linear entities on unknown/concrete layers reclassified as steel based on length range."
          />
          </>)}
          <ConfidenceRow
            label="Overlap Warnings"
            level={overlapLevel}
            detail={
              (meta.overlap_warnings?.length ?? 0) === 0
                ? "None detected"
                : meta.overlap_warnings!.join("; ")
            }
          />
          <ConfidenceRow
            label="Void Deductions"
            level={dedLevel}
            detail={
              (meta.deductions_applied ?? 0) > 0
                ? `${meta.deductions_applied} area(s) deducted`
                : "None applied"
            }
          />
          {!isPdf && (
          <ConfidenceRow
            label="Text Mining"
            level={textLevel}
            detail={
              [
                meta.annotation_steel
                  ? `${(meta.annotation_steel.weight_kg / 1000).toFixed(2)} t measured from ${meta.annotation_steel.callouts} rebar callout(s), included in totals`
                  : null,
                meta.text_steel_pending_review
                  ? `${meta.text_steel_pending_review.annotation_count} annotation(s) need an assumed span or length — not added to totals`
                  : null,
              ]
                .filter(Boolean)
                .join("; ") || "Disabled"
            }
          />
          )}
        </Box>
      </Collapse>
    </Paper>
  );
};

// ── Main component ────────────────────────────────────────────────────────

interface AggregatedResultsProps {
  result: AggregatedBoqResult;
  onReset: () => void;
  /** PDF flow: go back to the review step. */
  onBack?: () => void;
  projectId?: string;
  /** Resolves false when the save failed. */
  onSaveToProject?: (projectId: string) => Promise<boolean> | void;
  onBoqSaved?: (result?: AggregatedBoqResult) => Promise<void>;
  /** Called when the QS applies a review finding (typical-floor multiplier). */
  onResultChange?: (result: AggregatedBoqResult) => void;
}

const AggregatedResults = ({
  result,
  onReset,
  onBack,
  projectId,
  onSaveToProject,
  onBoqSaved,
  onResultChange,
}: AggregatedResultsProps) => {
  const { t } = useTranslation("dashboard");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    if (!projectId || !onSaveToProject) return;
    setSaving(true);
    try {
      if ((await onSaveToProject(projectId)) === false) return;
      setSaved(true);
      if (onBoqSaved) {
        await onBoqSaved(result);
      }
    } finally {
      setSaving(false);
    }
  };

  const successfulFiles = result.fileResults.filter((f) => f.qtoResult.success);
  const failedFiles = result.fileResults.filter((f) => !f.qtoResult.success);

  return (
    <Box sx={{ mt: 3 }}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          mb: 3,
          p: 2.5,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        {/* Header + Action Buttons */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 2
          }}>
          <Box>
            <Typography
              variant="h5"
              component="h2"
              color="primary"
              gutterBottom
              sx={{
                fontWeight: 600
              }}
            >
              {t("bulkUpload.results.title")}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("bulkUpload.results.filesProcessed", {
                count: result.metadata.filesProcessed,
              })}
              {result.metadata.tenderReferenceId &&
                t("bulkUpload.results.tenderRef", {
                  ref: result.metadata.tenderReferenceId,
                })}
              {failedFiles.length > 0 &&
                t("bulkUpload.results.failedCount", { count: failedFiles.length })}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
            {projectId && onSaveToProject && (
              <Button
                variant="contained"
                color={saved ? "success" : "primary"}
                onClick={handleSave}
                disabled={saving || saved}
                startIcon={
                  saving ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : saved ? (
                    <CheckCircleIcon />
                  ) : (
                    <SaveIcon />
                  )
                }
              >
                {saving
                  ? t("bulkUpload.results.saving")
                  : saved
                    ? t("bulkUpload.results.saved")
                    : t("bulkUpload.results.saveToProject")}
              </Button>
            )}

            {onBack && (
              <Button variant="outlined" onClick={onBack} disabled={saved}>
                Back to review
              </Button>
            )}
            <Button
              variant="contained"
              color="secondary"
              startIcon={<RefreshIcon />}
              onClick={onReset}
            >
              {t("bulkUpload.results.newUpload")}
            </Button>
          </Box>
        </Box>

        {/* Next Steps Guidance */}
        {!saved && (
          <Paper
            sx={{
              p: 2,
              mb: 3,
              borderRadius: 2,
              bgcolor: "info.50",
              border: "1px solid",
              borderColor: "info.light",
            }}
          >
            <Typography variant="subtitle2" gutterBottom sx={{
              fontWeight: 600
            }}>
              {t("bulkUpload.results.nextSteps")}
            </Typography>
            <Typography variant="body2" component="div" sx={{ color: "text.secondary" }}>
              <ol style={{ margin: 0, paddingLeft: 20 }}>
                <li>{t("bulkUpload.results.nextStep1")}</li>
                <li>{t("bulkUpload.results.nextStep2")}</li>
                <li>{t("bulkUpload.results.nextStep3")}</li>
              </ol>
            </Typography>
          </Paper>
        )}

        {/* Summary Cards */}
        <Grid container spacing={2} sx={{ mb: 4 }}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <SummaryCard
              title={t("bulkUpload.results.totalConcreteVolume")}
              value={result.totalConcrete.volume_m3}
              unit="m³"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <SummaryCard
              title={t("bulkUpload.results.totalConcreteWeight")}
              value={result.totalConcrete.weight_tonnes}
              unit="tonnes"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <SummaryCard
              title={t("bulkUpload.results.totalSteelWeight")}
              value={result.totalSteel.weight_tonnes}
              unit="tonnes"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <SummaryCard
              title={t("bulkUpload.results.totalSteelLength")}
              value={result.totalSteel.length_m}
              unit="m"
            />
          </Grid>
        </Grid>
      </Box>

      <HybridTakeoffPanel result={result} />
      <BimTakeoffPanel result={result} />

      {/* Confidence Report (shown when metadata is available) */}
      {result.fileResults.some((f) => f.qtoResult.metadata) && (() => {
        // Aggregate confidence metadata across all successful files
        const metas = result.fileResults
          .filter((f) => f.qtoResult.success && f.qtoResult.metadata)
          .map((f) => f.qtoResult.metadata as QtoConfidenceMeta);

        if (metas.length === 0) return null;

        const merged: QtoConfidenceMeta = {
          source: metas.every((m) => m.source === "pdf-ai") ? "pdf-ai" : undefined,
          // worst unit/scale confidence across files
          unit_confidence: (["low", "medium", "high"] as const).find((lvl) =>
            metas.some((m) => m.unit_confidence === lvl),
          ) ?? metas[0].unit_confidence,
          thickness_from_layer_name: metas.reduce((s, m) => s + (m.thickness_from_layer_name ?? 0), 0),
          thickness_from_user_override: metas.reduce((s, m) => s + (m.thickness_from_user_override ?? 0), 0),
          thickness_from_default: metas.reduce((s, m) => s + (m.thickness_from_default ?? 0), 0),
          diameter_from_layer_name: metas.reduce((s, m) => s + (m.diameter_from_layer_name ?? 0), 0),
          diameter_from_user_override: metas.reduce((s, m) => s + (m.diameter_from_user_override ?? 0), 0),
          diameter_from_default_16mm: metas.reduce((s, m) => s + (m.diameter_from_default_16mm ?? 0), 0),
          reclassified_count: metas.reduce((s, m) => s + (m.reclassified_count ?? 0), 0),
          deductions_applied: metas.reduce((s, m) => s + (m.deductions_applied ?? 0), 0),
          overlap_warnings: metas.flatMap((m) => m.overlap_warnings ?? []),
          text_steel_pending_review: metas.find((m) => m.text_steel_pending_review)?.text_steel_pending_review ?? null,
          annotation_steel: metas.some((m) => m.annotation_steel)
            ? {
                weight_kg: metas.reduce((s, m) => s + (m.annotation_steel?.weight_kg ?? 0), 0),
                callouts: metas.reduce((s, m) => s + (m.annotation_steel?.callouts ?? 0), 0),
              }
            : null,
          user_mapped_layers: metas.reduce((s, m) => s + (m.user_mapped_layers ?? 0), 0),
          auto_detected_layers: metas.reduce((s, m) => s + (m.auto_detected_layers ?? 0), 0),
        };

        return <ConfidenceReport meta={merged} />;
      })()}

      <DwgReviewPanel result={result} onResultChange={saved ? undefined : onResultChange} />

      {/* Merged BOQ */}
      {result.mergedBoq?.items?.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            p: 2.5,
            mb: 4,
            borderColor: "divider",
            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
          }}
        >
          <Typography
            variant="h6"
            gutterBottom
            sx={{
              fontWeight: 600,
              color: "text.primary"
            }}>
            {t("bulkUpload.results.mergedBoq")}
          </Typography>
          <BoqTable items={result.mergedBoq.items} showRateAmount={false} />
        </Paper>
      )}
      {/* Per-File Breakdown */}
      <Typography
        variant="h6"
        gutterBottom
        sx={{
          fontWeight: 600,
          color: "text.primary",
          mb: 1.5
        }}>
        {t("bulkUpload.results.perFileBreakdown")}
      </Typography>
      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{
          overflow: "hidden",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Table size="small">
          <TableHead sx={{ bgcolor: "grey.100" }}>
            <TableRow>
              <TableCell>
                <strong>{t("bulkUpload.results.fileName")}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{t("bulkUpload.results.concreteM3")}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{t("bulkUpload.results.concreteT")}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{t("bulkUpload.results.steelT")}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{t("bulkUpload.results.steelM")}</strong>
              </TableCell>
              <TableCell align="center">
                <strong>{t("bulkUpload.results.status")}</strong>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {result.fileResults.map((fileResult, index) => (
              <TableRow
                key={index}
                hover
                sx={{
                  bgcolor: fileResult.qtoResult.success
                    ? undefined
                    : "error.light",
                }}
              >
                <TableCell>{fileResult.fileName}</TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.concrete.volume_m3.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.concrete.weight_tonnes.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.steel.weight_tonnes.toFixed(
                        2,
                      )
                    : "-"}
                </TableCell>
                <TableCell align="right">
                  {fileResult.qtoResult.success
                    ? fileResult.qtoResult.qto.summary.steel.length_m.toFixed(2)
                    : "-"}
                </TableCell>
                <TableCell align="center">
                  <Typography
                    variant="caption"
                    sx={{
                      color: fileResult.qtoResult.success
                        ? "success.main"
                        : "error.main",
                      fontWeight: 600,
                    }}
                  >
                    {fileResult.qtoResult.success
                      ? t("bulkUpload.results.success")
                      : t("bulkUpload.results.failed")}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
            {/* Totals Row */}
            <TableRow sx={{ bgcolor: "grey.200" }}>
              <TableCell>
                <strong>{t("bulkUpload.results.total")}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalConcrete.volume_m3.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalConcrete.weight_tonnes.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalSteel.weight_tonnes.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{result.totalSteel.length_m.toFixed(2)}</strong>
              </TableCell>
              <TableCell align="center">
                <strong>
                  {successfulFiles.length}/{result.fileResults.length}
                </strong>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default AggregatedResults;
