import { Alert, Box, Button, Chip, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { useBulkUploadContext } from "../store/Provider";
import BimTakeoffPanel from "./BimTakeoffPanel";
import DwgReviewPanel from "./DwgReviewPanel";
import FileRoleText from "./FileRoleText";
import HybridTakeoffPanel from "./HybridTakeoffPanel";
import { fileRole } from "../resultFacts";

/**
 * Review of drawings (DWG/DXF) and models (RVT/IFC) before the results: which files
 * were read, what was measured from them, what is missing and what the AI check flagged.
 */
const CadReviewStep = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const result = store.state.aggregatedResult;
  if (!result) return null;

  const empty = !result.mergedBoq?.items?.length;
  // Models and rebar schedules are read together with the drawings, so they are not in fileResults.
  const otherFiles = [
    ...(result.bim?.map((b) => b.file) ?? []),
    ...(result.rebarSchedules?.schedules.filter((s) => s.kind !== "error").map((s) => s.file) ?? []),
  ];
  const files = [
    ...result.fileResults.map((f) => ({ name: f.fileName, ok: f.qtoResult.success, error: f.qtoResult.error, role: fileRole(f) })),
    ...otherFiles.filter((n) => !result.fileResults.some((f) => f.fileName === n)).map((name) => ({ name, ok: true, error: undefined, role: null })),
  ];

  return (
    <Box>
      <Box sx={{ mb: 3, p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 600 }}>
          {t("bulkUpload.cadReview.title")}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ maxWidth: 680, mt: 0.5 }}>
          {t("bulkUpload.cadReview.subtitle")}
        </Typography>
      </Box>

      {files.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mb: 1 }}>
            {t("bulkUpload.cadReview.files")}
          </Typography>
          {files.map((f, i) => (
            <Box key={`${f.name}-${i}`} sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 0.75 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                  {f.name}
                </Typography>
                {/* with the AI reading, a file can give quantities that only the totals show */}
                {f.role && !(f.role.role === "nothing" && result.hybrid) && <FileRoleText role={f.role} error={f.error} />}
              </Box>
              <Chip
                size="small"
                variant="outlined"
                color={f.ok ? "success" : "error"}
                label={f.ok ? t("bulkUpload.cadReview.read") : t("bulkUpload.cadReview.failed")}
              />
            </Box>
          ))}
        </Paper>
      )}

      {empty && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {t("bulkUpload.cadReview.nothing")}
        </Alert>
      )}

      <HybridTakeoffPanel result={result} />
      <BimTakeoffPanel result={result} />
      <DwgReviewPanel result={result} onResultChange={store.setAggregatedResult} />

      <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 2, mt: 3 }}>
        <Button variant="outlined" onClick={manager.startOver}>
          {t("bulkUpload.cadReview.back")}
        </Button>
        <Button variant="contained" onClick={() => store.setCurrentStep("results")} disabled={empty}>
          {t("bulkUpload.cadReview.next")}
        </Button>
      </Box>
    </Box>
  );
};

export default CadReviewStep;
