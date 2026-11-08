import { Box, Button, Paper, Typography } from "@mui/material";

import DeleteSweepIcon from "@mui/icons-material/DeleteSweep";
import FileItem from "./FileItem";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { StagedFile } from "src/shared/types/bulkUpload";
import { primaryColor } from "src/application/shared/themes";

interface FileStagingAreaProps {
  files: StagedFile[];
  isProcessing: boolean;
  onRemoveFile: (fileId: string) => void;
  onClearAll: () => void;
  onStartProcessing: () => void;
  formatFileSize: (bytes: number) => string;
}

const FileStagingArea = ({
  files,
  isProcessing,
  onRemoveFile,
  onClearAll,
  onStartProcessing,
  formatFileSize,
}: FileStagingAreaProps) => {
  if (files.length === 0) {
    return null;
  }

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);
  const hasZipFile = files.some((f) => f.name.toLowerCase().endsWith(".zip"));
  const allPdf = files.every((f) => f.name.toLowerCase().endsWith(".pdf"));

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2.5,
        mt: 3,
        borderColor: "divider",
        bgcolor: "background.paper",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 2,
        }}
      >
        <Box>
          <Typography variant="subtitle1" fontWeight={600}>
            Staged Files ({files.length})
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Total size: {formatFileSize(totalSize)}
            {hasZipFile && " (ZIP archive)"}
          </Typography>
        </Box>

        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            size="small"
            color="error"
            variant="outlined"
            startIcon={<DeleteSweepIcon />}
            onClick={onClearAll}
            disabled={isProcessing}
          >
            Clear All
          </Button>
        </Box>
      </Box>

      {/* File List */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 1,
          maxHeight: 300,
          overflowY: "auto",
          pr: 1,
          "&::-webkit-scrollbar": {
            width: "6px",
          },
          "&::-webkit-scrollbar-track": {
            bgcolor: "transparent",
          },
          "&::-webkit-scrollbar-thumb": {
            bgcolor: "grey.300",
          },
        }}
      >
        {files.map((file) => (
          <FileItem
            key={file.id}
            file={file}
            onRemove={onRemoveFile}
            disabled={isProcessing}
            formatFileSize={formatFileSize}
          />
        ))}
      </Box>

      {/* Start Processing Button */}
      <Box sx={{ mt: 2, display: "flex", justifyContent: "flex-end" }}>
        <Button
          variant="contained"
          size="large"
          startIcon={<PlayArrowIcon />}
          onClick={onStartProcessing}
          disabled={isProcessing || files.length === 0}
          sx={{
            bgcolor: primaryColor,
            "&:hover": {
              bgcolor: "#b58205",
            },
            px: 4,
          }}
        >
          {isProcessing
            ? allPdf
              ? "AI is reading the drawings…"
              : "Processing..."
            : allPdf
              ? `Run AI Takeoff on ${files.length} PDF${files.length > 1 ? "s" : ""}`
              : hasZipFile
              ? "Process ZIP Archive"
              : `Process ${files.length} File${files.length > 1 ? "s" : ""}`}
        </Button>
      </Box>
    </Paper>
  );
};

export default FileStagingArea;
