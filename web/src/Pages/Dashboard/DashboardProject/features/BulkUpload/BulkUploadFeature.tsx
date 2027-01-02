import { Box, CircularProgress, Paper, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { FileDropZone, FileList, Quantities } from "./components";
import BothTakeoffs, { FailedTakeoffs } from "./components/BothTakeoffs";
import OtherTakeoff from "./components/OtherTakeoff";
import Samples from "./components/Samples";
import TakeoffProgressPanel from "./components/TakeoffProgressPanel";
import { useBulkUploadContext } from "./store/Provider";
import { byKind } from "./uploadRules";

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

  useEffect(() => {
    void manager.open();
    return manager.stopFollowing;
  }, [project?.id]);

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

  const done = !!result;
  const running = byKind(state.stagedFiles).filter((g) => state.progress[g.kind]);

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
        <>
          <BothTakeoffs />
          <OtherTakeoff />
          <Quantities key={`${state.shown}-${state.results[state.shown!]?.job?.jobId}`} result={result} />
        </>
      ) : running.length ? (
        <Box sx={{ display: "grid", gap: 2 }}>
          <FailedTakeoffs />
          {running.map((g, i) => (
            <TakeoffProgressPanel key={g.kind} progress={state.progress[g.kind]!} files={g.files} comesIntoView={i === 0} />
          ))}
        </Box>
      ) : state.opening ? (
        <Box sx={{ py: 10, display: "grid", placeItems: "center" }} data-opening>
          <CircularProgress aria-label={t("bulkUpload.opening")} />
        </Box>
      ) : (
        <>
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
            onStart={manager.start}
            disabled={state.isProcessing}
            formatFileSize={manager.formatFileSize}
          />
        </Paper>
        {connection.samples && !state.stagedFiles.length && <Samples samples={connection.samples} onOpen={manager.openSample} disabled={state.isProcessing} />}
        </>
      )}
    </Box>
  );
};

export default BulkUploadFeature;
