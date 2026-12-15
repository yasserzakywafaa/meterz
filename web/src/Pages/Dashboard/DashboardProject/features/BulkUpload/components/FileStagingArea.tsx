import { Box, Button, Paper, Typography } from "@mui/material";

import DeleteSweepIcon from "@mui/icons-material/DeleteSweep";
import FileItem from "./FileItem";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { StagedFile } from "src/shared/types/bulkUpload";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface FileStagingAreaProps {
  files: StagedFile[];
  isProcessing: boolean;
  onRemoveFile: (fileId: string) => void;
  onClearAll: () => void;
  onStartProcessing: () => void;
  /** DWG/DXF only: open the layer table before measuring. */
  onCheckLayers?: () => void;
  formatFileSize: (bytes: number) => string;
}

const FileStagingArea = ({
  files,
  isProcessing,
  onRemoveFile,
  onClearAll,
  onStartProcessing,
  onCheckLayers,
  formatFileSize,
}: FileStagingAreaProps) => {
  const { t } = useTranslation("dashboard");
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
          <Typography variant="subtitle1" sx={{
            fontWeight: 600
          }}>
            {t("bulkUpload.staging.stagedFiles", { count: files.length })}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {t("bulkUpload.staging.totalSize", { size: formatFileSize(totalSize) })}
            {hasZipFile && t("bulkUpload.staging.zipArchive")}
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
            {t("bulkUpload.staging.clearAll")}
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
      <Box
        sx={{
          mt: 2,
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        {onCheckLayers && !allPdf && !hasZipFile && (
          <Button
            variant="text"
            onClick={onCheckLayers}
            disabled={isProcessing || files.length === 0}
          >
            {t("bulkUpload.staging.checkLayers")}
          </Button>
        )}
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
              ? t("bulkUpload.staging.aiReading")
              : t("bulkUpload.staging.processing")
            : allPdf
              ? t("bulkUpload.staging.runAiTakeoff", { count: files.length })
              : hasZipFile
                ? t("bulkUpload.staging.processZip")
                : t("bulkUpload.staging.makeBoq", { count: files.length })}
        </Button>
      </Box>
    </Paper>
  );
};

export default FileStagingArea;
