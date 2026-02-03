import { Box, Typography } from "@mui/material";
import { useBulkUploadContext } from "./store/Provider";
import {
  AggregatedResults,
  FileDropZone,
  FileStagingArea,
  ProcessingLogs,
  TenderFormFields,
} from "./components";

const BulkUploadFeature = () => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;

  // If we have aggregated results, show the results view
  if (state.aggregatedResult) {
    return (
      <Box>
        <AggregatedResults result={state.aggregatedResult} onReset={store.reset} />
        <ProcessingLogs logs={state.logs} isProcessing={state.isProcessing} />
      </Box>
    );
  }

  return (
    <Box>
      {/* Header */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h5" component="h2" gutterBottom>
          Bulk Upload - Quantity Takeoff
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Upload multiple DWG/DXF files or a ZIP archive to process quantities in bulk.
        </Typography>
      </Box>

      {/* Tender Information Form */}
      <TenderFormFields
        formData={state.formData}
        onChange={store.updateFormField}
        disabled={state.isProcessing}
      />

      {/* File Drop Zone */}
      <FileDropZone
        onFilesSelected={manager.handleFilesSelected}
        disabled={state.isProcessing}
      />

      {/* Staged Files List */}
      <FileStagingArea
        files={state.stagedFiles}
        isProcessing={state.isProcessing}
        onRemoveFile={store.removeFile}
        onClearAll={store.clearFiles}
        onStartProcessing={manager.startBulkProcessing}
        formatFileSize={manager.formatFileSize}
      />

      {/* Processing Logs */}
      <ProcessingLogs logs={state.logs} isProcessing={state.isProcessing} />
    </Box>
  );
};

export default BulkUploadFeature;
