import { Box, Paper, Typography } from "@mui/material";
import React, { useRef, useState } from "react";

import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import FolderZipIcon from "@mui/icons-material/FolderZip";
import { primaryColor, primaryAlpha } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface FileDropZoneProps {
  onFilesSelected: (files: FileList | File[]) => void;
  disabled: boolean;
  /** Size and count limits shown under the hint, when not the usual ones. */
  limits?: string;
}

const FileDropZone = ({ onFilesSelected, disabled, limits }: FileDropZoneProps) => {
  const { t } = useTranslation("dashboard");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (disabled) return;

    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      // Reset input so same file can be selected again
      e.target.value = "";
    }
  };

  const handleClick = () => {
    if (!disabled && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 4,
        textAlign: "center",
        borderStyle: "dashed",
        borderWidth: 2,
        borderColor: disabled
          ? "text.secondary"
          : dragActive
            ? primaryColor
            : "borderStrong",
        bgcolor: disabled
          ? "action.disabledBackground"
          : dragActive
            ? "action.selected"
            : "background.paper",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.2s ease",
        opacity: disabled ? 0.6 : 1,
        boxShadow: dragActive ? `0 0 0 4px ${primaryAlpha(0.13)}` : "none",
        "&:hover": disabled
          ? {}
          : {
              borderColor: primaryColor,
              bgcolor: "action.hover",
              boxShadow: `0 0 0 2px ${primaryAlpha(0.08)}`,
            },
      }}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
      onClick={handleClick}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".dwg,.dxf,.zip,.pdf,.rvt,.ifc,.xlsx,.xlsm,.csv"
        style={{ display: "none" }}
        onChange={handleFileInputChange}
        disabled={disabled}
      />
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 1.5,
          mb: 2,
          "& .MuiSvgIcon-root": {
            fontSize: 44,
            color: dragActive ? primaryColor : "text.secondary",
            transition: "color 0.2s, transform 0.2s",
          },
          "&:hover .MuiSvgIcon-root": disabled ? {} : { color: primaryColor },
        }}
      >
        <CloudUploadIcon />
        <FolderZipIcon />
      </Box>
      <Typography variant="h6" gutterBottom sx={{
        fontWeight: 600
      }}>
        {disabled ? t("bulkUpload.dropZone.processing") : t("bulkUpload.dropZone.dropFiles")}
      </Typography>
      <Typography variant="body2" gutterBottom sx={{ color: "text.secondary" }}>
        {disabled
          ? t("bulkUpload.dropZone.waitForProcessing")
          : t("bulkUpload.dropZone.dragHint")}
      </Typography>
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          display: "block",
        }}
      >
        {limits ?? t("bulkUpload.dropZone.fileLimits")}
      </Typography>
    </Paper>
  );
};

export default FileDropZone;
