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
import CadReviewStep from "./components/CadReviewStep";
import PdfReviewStep from "./PdfReviewStep/PdfReviewStep";
import { useTranslation } from "react-i18next";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: () => Promise<void>;
}

const CAD_STEP_KEYS = ["stage", "results"];
const PDF_STEP_KEYS = ["stage", "reviewAi", "results"];
const DEMO_STEP_KEYS = ["upload", "review", "results"];

const BulkUploadFeature = ({ projectId, onBoqSaved }: BulkUploadFeatureProps) => {
  const { t } = useTranslation("dashboard");
  const { t: tPage } = useTranslation("page");
  const { store, manager, demo } = useBulkUploadContext();
  const { state } = store;
  const {
    store: { state: { project: openProject } },
  } = useDashboardProjectContext();
  // The demo belongs to no project, even if one was open in the dashboard before.
  const project = demo ? null : openProject;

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
  const STEPS = demo
    ? DEMO_STEP_KEYS.map((k) => tPage(`demo.steps.${k}`))
    : (isPdfFlow ? PDF_STEP_KEYS : CAD_STEP_KEYS).map((k) => t(`bulkUpload.steps.${k}`));

  // Results step
  if (state.currentStep === "results" && state.aggregatedResult) {
    return (
      <>
        <Stepper activeStep={STEPS.length - 1} sx={{ mb: 3 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <AggregatedResults
          result={state.aggregatedResult}
          onReset={manager.startOver}
          onBack={
            state.pdfTakeoff
              ? () => store.setCurrentStep("review-pdf")
              : demo
                ? () => store.setCurrentStep("review-cad")
                : undefined
          }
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

  // Demo: what was read from the drawings and models, before the results
  if (state.currentStep === "review-cad" && state.aggregatedResult) {
    return (
      <>
        <Stepper activeStep={1} sx={{ mb: 3 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <CadReviewStep />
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
          limits={demo ? tPage("demo.fileLimits") : undefined}
        />
      </Box>
      {/* Staged Files List (directly after drop zone for uninterrupted flow) */}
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
