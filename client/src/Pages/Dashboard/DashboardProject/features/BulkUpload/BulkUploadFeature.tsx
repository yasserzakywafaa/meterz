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
import PdfReviewStep from "./PdfReviewStep/PdfReviewStep";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: () => Promise<void>;
}

const CAD_STEPS = ["Stage Files", "Map Layers", "Results"];
const PDF_STEPS = ["Stage Files", "Review AI Takeoff", "Results"];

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

  const isPdfFlow =
    state.pdfTakeoff !== null ||
    (state.stagedFiles.length > 0 &&
      state.stagedFiles.every((f) => f.name.toLowerCase().endsWith(".pdf")));
  const STEPS = isPdfFlow ? PDF_STEPS : CAD_STEPS;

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
          onBack={state.pdfTakeoff ? () => store.setCurrentStep("review-pdf") : undefined}
          projectId={projectId}
          onSaveToProject={projectId ? manager.handleSaveToProject : undefined}
          onBoqSaved={onBoqSaved}
        />
      </>
    );
  }

  // PDF review step
  if (state.currentStep === "review-pdf" && state.pdfTakeoff) {
    return (
      <>
        <Stepper activeStep={1} sx={{ mb: 3 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <PdfReviewStep />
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
          Upload DWG/DXF files (or a ZIP) to map CAD layers before quantities are
          calculated, or upload vector PDF drawings and let AI read the sheets —
          you&apos;ll review what it found before the BOQ is built.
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
