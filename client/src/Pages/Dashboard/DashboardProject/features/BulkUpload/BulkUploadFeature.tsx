import {
  AggregatedResults,
  FileDropZone,
  FileStagingArea,
  ProcessingLogs,
  TenderFormFields,
} from "./components";
import { Accordion, AccordionDetails, AccordionSummary, Box, Typography } from "@mui/material";

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useBulkUploadContext } from "./store/Provider";

interface BulkUploadFeatureProps {
  projectId?: string;
  onBoqSaved?: () => Promise<void>;
}

const BulkUploadFeature = ({ projectId, onBoqSaved }: BulkUploadFeatureProps) => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;

  // If we have aggregated results, show the results view
  if (state.aggregatedResult) {
    return (
      <Box>
        <AggregatedResults
          result={state.aggregatedResult}
          onReset={store.reset}
          projectId={projectId}
          onSaveToProject={projectId ? manager.handleSaveToProject : undefined}
          onBoqSaved={onBoqSaved}
        />
        <ProcessingLogs logs={state.logs} isProcessing={state.isProcessing} />
      </Box>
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
          Upload one or more DWG/DXF files, or a ZIP archive, to extract
          quantities and build your Bill of Quantities.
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

      {/* Tender Information (optional, collapsed by default) */}
      <Accordion
        sx={{
          mb: 2,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
          "&:before": { display: "none" },
        }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" color="text.secondary">
            Tender information (optional)
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <TenderFormFields
            formData={state.formData}
            onChange={store.updateFormField}
            disabled={state.isProcessing}
          />
        </AccordionDetails>
      </Accordion>

      {/* Processing Logs */}
      <ProcessingLogs logs={state.logs} isProcessing={state.isProcessing} />
    </Box>
  );
};

export default BulkUploadFeature;
