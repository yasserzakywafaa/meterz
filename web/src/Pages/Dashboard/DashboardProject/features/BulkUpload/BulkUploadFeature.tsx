import {
  AggregatedResults,
  FileDropZone,
  FileStagingArea,
} from "./components";
import { Box, Typography } from "@mui/material";

import { DisciplineTrade } from "src/shared/types/bulkUpload";
import { useBulkUploadContext } from "./store/Provider";
import { useDashboardProjectContext } from "../../store/Provider";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: () => Promise<void>;
}

const BulkUploadFeature = ({ projectId, onBoqSaved }: BulkUploadFeatureProps) => {
  const { t } = useTranslation("dashboard");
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

  // If we have aggregated results, show the results view
  if (state.aggregatedResult) {
    return (
      <AggregatedResults
        result={state.aggregatedResult}
        onReset={store.reset}
        projectId={projectId}
        onSaveToProject={projectId ? manager.handleSaveToProject : undefined}
        onBoqSaved={onBoqSaved}
      />
    );
  }

  return (
    <Box>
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

        {/* File Drop Zone */}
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
        onStartProcessing={manager.startBulkProcessing}
        formatFileSize={manager.formatFileSize}
      />
    </Box>
  );
};

export default BulkUploadFeature;
