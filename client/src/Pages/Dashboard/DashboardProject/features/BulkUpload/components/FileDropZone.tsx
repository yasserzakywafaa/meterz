import { Box, Paper, Typography } from "@mui/material";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import FolderZipIcon from "@mui/icons-material/FolderZip";
import React, { useRef, useState } from "react";
import { primaryColor } from "src/application/shared/themes";

interface FileDropZoneProps {
  onFilesSelected: (files: FileList | File[]) => void;
  disabled: boolean;
}

const FileDropZone = ({ onFilesSelected, disabled }: FileDropZoneProps) => {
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
          ? "grey.300"
          : dragActive
            ? primaryColor
            : "grey.400",
        bgcolor: disabled
          ? "grey.100"
          : dragActive
            ? "action.hover"
            : "background.paper",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.2s",
        opacity: disabled ? 0.6 : 1,
        "&:hover": disabled
          ? {}
          : {
              borderColor: primaryColor,
              bgcolor: "action.hover",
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
        accept=".dwg,.dxf,.zip"
        style={{ display: "none" }}
        onChange={handleFileInputChange}
        disabled={disabled}
      />

      <Box sx={{ display: "flex", justifyContent: "center", gap: 2, mb: 2 }}>
        <CloudUploadIcon
          sx={{
            fontSize: 48,
            color: dragActive ? primaryColor : "text.secondary",
            transition: "color 0.2s",
          }}
        />
        <FolderZipIcon
          sx={{
            fontSize: 48,
            color: dragActive ? primaryColor : "text.secondary",
            transition: "color 0.2s",
          }}
        />
      </Box>

      <Typography variant="h6" gutterBottom>
        {disabled ? "Processing in progress..." : "Drop DWG/DXF files or ZIP archive here"}
      </Typography>

      <Typography variant="body2" color="text.secondary" gutterBottom>
        {disabled
          ? "Please wait until processing is complete"
          : "Click to browse or drag and drop your files"}
      </Typography>

      <Typography variant="caption" color="text.disabled">
        Supported: .dwg, .dxf (multiple files) or .zip (single archive) | Max 50MB per file | Max 20 files
      </Typography>
    </Paper>
  );
};

export default FileDropZone;
