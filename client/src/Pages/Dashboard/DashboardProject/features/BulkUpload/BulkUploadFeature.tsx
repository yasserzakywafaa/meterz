import {
  AggregatedResults,
  FileDropZone,
  FileStagingArea,
} from "./components";
import { Box, Step, StepLabel, Stepper, Typography } from "@mui/material";

import { DisciplineTrade } from "src/shared/types/bulkUpload";
import { useBulkUploadContext } from "./store/Provider";
import { useDashboardProjectContext } from "../../store/Provider";
import { useEffect } from "react";
import LayerMappingStep from "./LayerMappingStep/LayerMappingStep";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: () => Promise<void>;
}

const STEPS = ["Stage Files", "Map Layers", "Results"];
const STEP_INDEX: Record<string, number> = { stage: 0, "map-layers": 1, results: 2 };

const BulkUploadFeature = ({ projectId, onBoqSaved }: BulkUploadFeatureProps) => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;
  const {
    store: { state: { project } },
  } = useDashboardProjectContext();

  // Sync project tender info into BulkUpload state for API metadata
  useEffect(() => {
    const ti = project?.tenderInfo;
    store.setFormData({
      tenderReferenceId: ti?.referenceId ?? "",
      submissionDeadline: ti?.submissionDeadline ?? "",
      discipline: ti?.discipline ?? DisciplineTrade.ALL,
    });
  }, [project?.tenderInfo]);

  // Sync project steel uplift factors for QTO overrides
  useEffect(() => {
    store.setSteelUpliftFactors(project?.settings?.steelUpliftFactors);
  }, [project?.settings?.steelUpliftFactors]);

  // Results step
  if (state.currentStep === "results" && state.aggregatedResult) {
    return (
      <>
        <Stepper activeStep={2} sx={{ mb: 3 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <AggregatedResults
          result={state.aggregatedResult}
          onReset={store.reset}
          projectId={projectId}
          onSaveToProject={projectId ? manager.handleSaveToProject : undefined}
          onBoqSaved={onBoqSaved}
        />
      </>
    );
  }

  // Layer mapping step
  if (state.currentStep === "map-layers") {
    return (
      <>
        <Stepper activeStep={1} sx={{ mb: 3 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <LayerMappingStep />
      </>
    );
  }

  // Stage files step (default)
  return (
    <Box>
      <Stepper activeStep={0} sx={{ mb: 3 }}>
        {STEPS.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      <Box
        sx={{
          mb: 3,
          p: 3,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
        }}
      >
        <Typography
          variant="h5"
          component="h2"
          fontWeight={600}
          letterSpacing="-0.01em"
          gutterBottom
        >
          Quantity Takeoff
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ maxWidth: 560, mb: 3 }}
        >
          Upload one or more DWG/DXF files, or a ZIP archive. You&apos;ll
          confirm layer assignments before quantities are calculated.
        </Typography>

        <FileDropZone
          onFilesSelected={manager.handleFilesSelected}
          disabled={state.isProcessing}
        />
      </Box>

      <FileStagingArea
        files={state.stagedFiles}
        isProcessing={state.isProcessing}
        onRemoveFile={store.removeFile}
        onClearAll={store.clearFiles}
        onStartProcessing={manager.startBulkProcessing}
        formatFileSize={manager.formatFileSize}
      />
    </Box>
  );
};

export default BulkUploadFeature;
