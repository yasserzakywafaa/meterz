import { Box, Button, Paper, Typography } from "@mui/material";

import { CollapseRow, prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import DeleteSweepIcon from "@mui/icons-material/DeleteSweep";
import FileItem from "./FileItem";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { StagedFile } from "src/shared/types/bulkUpload";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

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
  const { t } = useTranslation("dashboard");
  /** Removed by the user: still in `files` while their row closes. */
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  // after files are added, the button that starts the takeoff comes into view
  const start = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  useEffect(() => {
    if (files.length > count.current && !isProcessing) start.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    count.current = files.length;
  }, [files.length]);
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
            {totalSize > 0 && t("bulkUpload.staging.totalSize", { size: formatFileSize(totalSize) })}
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
          paddingInlineEnd: 1,
          "&::-webkit-scrollbar": {
            width: "6px",
          },
          "&::-webkit-scrollbar-track": {
            bgcolor: "transparent",
          },
          "&::-webkit-scrollbar-thumb": {
            bgcolor: "action.disabledBackground",
          },
        }}
      >
        {files.map((file) => (
          <CollapseRow
            key={file.id}
            open={!removedIds.includes(file.id)}
            onCollapsed={() => onRemoveFile(file.id)}
            // The space above a row closes with it.
            sx={{ mb: removedIds.includes(file.id) ? -1 : 0 }}
          >
            <FileItem
              file={file}
              onRemove={(id) => setRemovedIds((ids) => [...ids, id])}
              disabled={isProcessing || removedIds.includes(file.id)}
              formatFileSize={formatFileSize}
            />
          </CollapseRow>
        ))}
      </Box>
      {/* Start Processing Button */}
      <Box ref={start} sx={{ mt: 2, display: isProcessing ? "none" : "flex", justifyContent: "flex-end", scrollMarginBottom: 32 }}>
        <Button
          variant="contained"
          size="large"
          startIcon={<PlayArrowIcon />}
          onClick={onStartProcessing}
        >
          {allPdf
            ? t("bulkUpload.staging.runAiTakeoff", { count: files.length })
            : hasZipFile
              ? t("bulkUpload.staging.processZip")
              : t("bulkUpload.staging.processFiles", { count: files.length })}
        </Button>
      </Box>
    </Paper>
  );
};

export default FileStagingArea;
