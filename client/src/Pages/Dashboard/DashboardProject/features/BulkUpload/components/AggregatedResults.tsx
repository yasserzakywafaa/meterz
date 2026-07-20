import { BoqTable, SummaryCard } from "../../shared";
import {
  Box,
  Button,
  CircularProgress,
  Grid,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";

import { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RefreshIcon from "@mui/icons-material/Refresh";
import SaveIcon from "@mui/icons-material/Save";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface AggregatedResultsProps {
  result: AggregatedBoqResult;
  onReset: () => void;
  projectId?: string;
  onSaveToProject?: (projectId: string) => void;
  onBoqSaved?: () => Promise<void>;
}

const AggregatedResults = ({
  result,
  onReset,
  projectId,
  onSaveToProject,
  onBoqSaved,
}: AggregatedResultsProps) => {
  const { t } = useTranslation("dashboard");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    if (!projectId || !onSaveToProject) return;
    setSaving(true);
    try {
      await onSaveToProject(projectId);
      setSaved(true);
      if (onBoqSaved) {
        await onBoqSaved();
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
