import {
  AggregatedResults,
  FileDropZone,
  FileStagingArea,
} from "./components";
import { Box, Step, StepLabel, Stepper, Typography } from "@mui/material";

import { AggregatedBoqResult, DisciplineTrade } from "src/shared/types/bulkUpload";
import { useBulkUploadContext } from "./store/Provider";
import { useDashboardProjectContext } from "../../store/Provider";
import { useEffect } from "react";
import LayerMappingStep from "./LayerMappingStep/LayerMappingStep";
import PdfReviewStep from "./PdfReviewStep/PdfReviewStep";
import { useTranslation } from "react-i18next";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: (result?: AggregatedBoqResult) => Promise<void>;
}

const CAD_STEP_KEYS = ["stage", "mapLayers", "results"];
const PDF_STEP_KEYS = ["stage", "reviewAi", "results"];

const BulkUploadFeature = ({ projectId, onBoqSaved }: BulkUploadFeatureProps) => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const { state } = store;
  const {
    store: { state: { project } },
  } = useDashboardProjectContext();

  // A PDF AI takeoff runs on the server as a job: tag it with the project and,
  // when the tab opens (e.g. after a reload), follow a takeoff still running.
  useEffect(() => {
    store.setProjectId(projectId);
    manager.resumePdfTakeoff(projectId);
    return () => manager.stopPdfPolling();
  }, [projectId]);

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
  const STEPS = (isPdfFlow ? PDF_STEP_KEYS : CAD_STEP_KEYS).map((k) =>
    t(`bulkUpload.steps.${k}`),
  );

  // One click: measure, save to the project BOQ and open the BOQ tab.
  // Without a project (or when saving fails) the results step stays open.
  const makeBoq = async (checkLayers = false) => {
    const result = await manager.makeBoq({ checkLayers });
    if (!result || !projectId) return;
    if (await manager.handleSaveToProject(projectId, result)) {
      await onBoqSaved?.(result);
    }
  };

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
          onReset={() => {
            manager.stopPdfPolling();
            store.reset();
          }}
          onBack={state.pdfTakeoff ? () => store.setCurrentStep("review-pdf") : undefined}
          projectId={projectId}
          onSaveToProject={projectId ? manager.handleSaveToProject : undefined}
          onBoqSaved={onBoqSaved}
          onResultChange={store.setAggregatedResult}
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
          gutterBottom
          sx={{
            fontWeight: 600,
            letterSpacing: "-0.01em"
          }}>
          {t("bulkUpload.title")}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            maxWidth: 560,
            mb: 3,
          }}
        >
          {t("bulkUpload.subtitle")}
        </Typography>

        <FileDropZone
          onFilesSelected={manager.handleFilesSelected}
          disabled={state.isProcessing}
        />
      </Box>
      {/* Staged Files List (directly after drop zone for uninterrupted flow) */}
      <FileStagingArea
        files={state.stagedFiles}
        isProcessing={state.isProcessing}
        onRemoveFile={store.removeFile}
        onClearAll={store.clearFiles}
        onStartProcessing={() => makeBoq()}
        onCheckLayers={() => makeBoq(true)}
        formatFileSize={manager.formatFileSize}
      />
    </Box>
  );
};

export default BulkUploadFeature;
