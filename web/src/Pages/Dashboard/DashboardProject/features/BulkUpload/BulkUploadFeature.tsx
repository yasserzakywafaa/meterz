import { Box, Step, StepLabel, Stepper, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { DisciplineTrade } from "src/shared/types/bulkUpload";
import { AggregatedResults, FileDropZone, FileStagingArea } from "./components";
import TakeoffProgressPanel from "./components/TakeoffProgressPanel";
import CadReviewStep from "./components/CadReviewStep";
import PdfReviewStep from "./PdfReviewStep/PdfReviewStep";
import { useBulkUploadContext } from "./store/Provider";

const STEP_KEYS = ["upload", "review", "results"] as const;

/**
 * The takeoff: upload, review, results. The same on every page that shows it; what differs (where the
 * data comes from, limits, saving) is in the connection given to the provider.
 */
const BulkUploadFeature = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager, connection } = useBulkUploadContext();
  const { state } = store;
  const { project, limits, save } = connection;

  // A PDF takeoff runs on the server as a job: tag it with the project and, when the page opens
  // (e.g. after a reload), follow one still running.
  useEffect(() => {
    store.setProjectId(project?.id);
    manager.resumePdfTakeoff();
    return () => manager.stopPdfPolling();
  }, [project?.id]);

  // Tender details and steel uplift of the project go with every request
  useEffect(() => {
    store.setFormData({
      tenderReferenceId: project?.tenderInfo?.referenceId ?? "",
      submissionDeadline: project?.tenderInfo?.submissionDeadline ?? "",
      discipline: project?.tenderInfo?.discipline ?? DisciplineTrade.ALL,
    });
  }, [project?.tenderInfo]);
  useEffect(() => {
    store.setSteelUpliftFactors(project?.steelUpliftFactors);
  }, [project?.steelUpliftFactors]);

  const result = state.aggregatedResult;

  // A rule confirmed or changed on the steel rules page counts here at once: when a result is shown, and
  // when the reader comes back to this page
  const follow = useRef(manager.followSteelRules);
  follow.current = manager.followSteelRules;
  const rulesVersion = result?.steel?.rulesVersion;
  useEffect(() => {
    if (!rulesVersion) return;
    const look = () => {
      if (document.visibilityState === "visible") void follow.current();
    };
    look();
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [rulesVersion]);

  const step =
    state.currentStep === "results" && result ? 2
    : (state.currentStep === "review-pdf" && state.pdfTakeoff) || (state.currentStep === "review-cad" && result) ? 1
    : 0;

  // the next step starts at its beginning, wherever the page was scrolled to
  const top = useRef<HTMLDivElement>(null);
  const before = useRef(step);
  useEffect(() => {
    if (before.current !== step) top.current?.scrollIntoView({ block: "start" });
    before.current = step;
  }, [step]);

  return (
    <Box ref={top} sx={{ scrollMarginTop: 96 }}>
      <Stepper activeStep={step} sx={{ mb: 3 }}>
        {STEP_KEYS.map((key) => (
          <Step key={key}>
            <StepLabel>{t(`bulkUpload.steps.${key}`)}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {step === 2 && result && (
        <AggregatedResults
          result={result}
          onReset={manager.startOver}
          onBack={() => store.setCurrentStep(state.pdfTakeoff ? "review-pdf" : "review-cad")}
          onSave={save && (() => save(result))}
          onResultChange={store.setAggregatedResult}
        />
      )}

      {step === 1 && (state.currentStep === "review-pdf" ? <PdfReviewStep /> : <CadReviewStep />)}

      {step === 0 && (
        <>
          {state.progress ? (
            <TakeoffProgressPanel progress={state.progress} />
          ) : (
            <Box sx={{ mb: 3, p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}>
              <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, letterSpacing: "-0.01em" }}>
                {t("bulkUpload.title")}
              </Typography>
              <Typography variant="body2" color="textSecondary" sx={{ maxWidth: 560, mb: 3 }}>
                {t("bulkUpload.subtitle")}
              </Typography>
              <FileDropZone onFilesSelected={manager.handleFilesSelected} disabled={state.isProcessing} limits={limits.hint} />
            </Box>
          )}
          <FileStagingArea
            files={state.stagedFiles}
            isProcessing={state.isProcessing}
            onRemoveFile={store.removeFile}
            onClearAll={store.clearFiles}
            onStartProcessing={manager.startBulkProcessing}
            formatFileSize={manager.formatFileSize}
          />
        </>
      )}
    </Box>
  );
};

export default BulkUploadFeature;
