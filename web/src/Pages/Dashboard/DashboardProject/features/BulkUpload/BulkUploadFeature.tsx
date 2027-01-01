import { Box, Paper, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { DisciplineTrade } from "src/shared/types/bulkUpload";
import { FileDropZone, FileList, Quantities } from "./components";
import TakeoffProgressPanel from "./components/TakeoffProgressPanel";
import { useBulkUploadContext } from "./store/Provider";

/**
 * The takeoff: drop the drawings, wait, see the quantities. Nothing stands between the files and the numbers.
 * The same on every page that shows it; what differs (where the data comes from, limits, saving) is in the
 * connection given to the provider.
 */
const BulkUploadFeature = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager, connection } = useBulkUploadContext();
  const { state } = store;
  const { project, limits } = connection;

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

  const done = state.currentStep === "results" && !!result;

  // the quantities start at their beginning, wherever the page was scrolled to
  const top = useRef<HTMLDivElement>(null);
  const before = useRef(done);
  useEffect(() => {
    if (before.current !== done) top.current?.scrollIntoView({ block: "start" });
    before.current = done;
  }, [done]);

  return (
    <Box ref={top} sx={{ scrollMarginTop: 96 }}>
      {done ? (
        <Quantities result={result} />
      ) : state.progress ? (
        <TakeoffProgressPanel progress={state.progress} files={state.stagedFiles} />
      ) : (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h5" component="h2" sx={{ fontWeight: 600, letterSpacing: "-0.02em", fontSize: { xs: 24, sm: 28 } }}>
            {t("bulkUpload.title")}
          </Typography>
          <Typography color="textSecondary" sx={{ maxWidth: "70ch", mb: 2.5 }}>
            {t("bulkUpload.subtitle")}
          </Typography>
          <FileDropZone onFilesSelected={manager.handleFilesSelected} disabled={state.isProcessing} limits={limits.hint} />
          <FileList
            files={state.stagedFiles}
            onRemoveFile={store.removeFile}
            onClearAll={store.clearFiles}
            onStart={manager.startBulkProcessing}
            formatFileSize={manager.formatFileSize}
          />
        </Paper>
      )}
    </Box>
  );
};

export default BulkUploadFeature;
