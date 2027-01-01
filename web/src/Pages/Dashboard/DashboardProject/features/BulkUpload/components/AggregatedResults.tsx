import { BoqTable } from "../../shared";
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Collapse,
  Paper,
  Typography,
} from "@mui/material";

import { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import RefreshIcon from "@mui/icons-material/Refresh";
import SaveIcon from "@mui/icons-material/Save";
import { useEffect, useState } from "react";
import DwgReviewPanel from "./DwgReviewPanel";
import HybridTakeoffPanel from "./HybridTakeoffPanel";
import BimTakeoffPanel from "./BimTakeoffPanel";
import SteelResults from "./SteelResults";
import ConfidenceReport from "./ConfidenceReport";
import PerFileTable from "./PerFileTable";
import { useTranslation } from "react-i18next";

interface AggregatedResultsProps {
  result: AggregatedBoqResult;
  onReset: () => void;
  onBack: () => void;
  /** Resolves with false when it could not be saved. Left out: no save button. */
  onSave?: () => Promise<boolean>;
  /** Called when the QS applies a review finding (typical-floor multiplier). */
  onResultChange?: (result: AggregatedBoqResult) => void;
}

const AggregatedResults = ({
  result,
  onReset,
  onBack,
  onSave,
  onResultChange,
}: AggregatedResultsProps) => {
  const { t } = useTranslation("dashboard");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // other totals than the saved ones (e.g. a steel rule was confirmed meanwhile) can be saved again
  useEffect(() => setSaved(false), [result]);
  const [showDetails, setShowDetails] = useState(false);

  const handleSave = async () => {
    if (!onSave) return;
    setSaving(true);
    try {
      setSaved(await onSave());
    } finally {
      setSaving(false);
    }
  };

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
            {onSave && (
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

            <Button variant="outlined" onClick={onBack} disabled={saved}>
              {t("bulkUpload.steelResults.backToReview")}
            </Button>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={onReset}
            >
              {t("bulkUpload.results.newUpload")}
            </Button>
          </Box>
        </Box>

      </Box>

      <SteelResults result={result} />

      {/* Bill of quantities */}
      {result.mergedBoq?.items?.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderColor: "divider" }}>
          <Typography variant="h6" gutterBottom sx={{ fontWeight: 600, color: "text.primary" }}>
            {t("bulkUpload.results.mergedBoq")}
          </Typography>
          <BoqTable items={result.mergedBoq.items} showRateAmount={false} />
        </Paper>
      )}

      {/* How each number was measured: for the engineer who wants to check, folded away */}
      <Paper variant="outlined" sx={{ mb: 4, borderColor: "divider" }}>
        <ButtonBase
          onClick={() => setShowDetails((v) => !v)}
          aria-expanded={showDetails}
          sx={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", px: 2.5, py: 1.5 }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            {t("bulkUpload.steelResults.howMeasured")}
          </Typography>
          {showDetails ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        </ButtonBase>
        <Collapse in={showDetails} unmountOnExit>
          <Box sx={{ p: 2.5, pt: 0 }}>
      <HybridTakeoffPanel result={result} />
      <BimTakeoffPanel result={result} />

      <ConfidenceReport result={result} />

      <DwgReviewPanel result={result} onResultChange={saved ? undefined : onResultChange} />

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
      <PerFileTable result={result} />
          </Box>
        </Collapse>
      </Paper>
    </Box>
  );
};

export default AggregatedResults;
