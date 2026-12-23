import {
  Box,
  Chip,
  IconButton,
  LinearProgress,
  Tooltip,
  Typography,
} from "@mui/material";
import { FileUploadStatus, StagedFile } from "src/shared/types/bulkUpload";

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DeleteIcon from "@mui/icons-material/Delete";
import ErrorIcon from "@mui/icons-material/Error";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface FileItemProps {
  file: StagedFile;
  onRemove: (fileId: string) => void;
  disabled: boolean;
  formatFileSize: (bytes: number) => string;
}

const getStatusConfig = (
  status: FileUploadStatus,
  t: (key: string) => string,
) => {
  switch (status) {
    case FileUploadStatus.PENDING:
      return {
        label: t("bulkUpload.fileStatus.pending"),
        color: "default" as const,
        icon: <HourglassEmptyIcon sx={{ fontSize: 14 }} />,
        bgcolor: "#e0e0e0",
      };
    case FileUploadStatus.UPLOADING:
      return {
        label: t("bulkUpload.fileStatus.uploading"),
        color: "info" as const,
        icon: null,
        bgcolor: "#2196f3",
      };
    case FileUploadStatus.PARSING:
      return {
        label: t("bulkUpload.fileStatus.parsing"),
        color: "warning" as const,
        icon: null,
        bgcolor: primaryColor,
      };
    case FileUploadStatus.PARSED:
      return {
        label: t("bulkUpload.fileStatus.parsed"),
        color: "success" as const,
        icon: <CheckCircleIcon sx={{ fontSize: 14 }} />,
        bgcolor: "#4caf50",
      };
    case FileUploadStatus.ERROR:
      return {
        label: t("bulkUpload.fileStatus.error"),
        color: "error" as const,
        icon: <ErrorIcon sx={{ fontSize: 14 }} />,
        bgcolor: "#f44336",
      };
    default:
      return {
        label: t("bulkUpload.fileStatus.unknown"),
        color: "default" as const,
        icon: null,
        bgcolor: "#9e9e9e",
      };
  }
};

const FileItem = ({
  file,
  onRemove,
  disabled,
  formatFileSize,
}: FileItemProps) => {
  const { t } = useTranslation("dashboard");
  const statusConfig = getStatusConfig(file.status, t);
  const showProgress =
    file.status === FileUploadStatus.UPLOADING ||
    file.status === FileUploadStatus.PARSING;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        p: 1.5,
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor:
          file.status === FileUploadStatus.ERROR
            ? "error.main"
            : file.status === FileUploadStatus.PARSED
              ? "success.main"
              : "divider",
        transition: "all 0.2s",
        "&:hover": {
          bgcolor: "action.hover",
        },
      }}
    >
      {/* File Icon */}
      <InsertDriveFileIcon
        sx={{
          color:
            file.status === FileUploadStatus.ERROR
              ? "error.main"
              : file.status === FileUploadStatus.PARSED
                ? "success.main"
                : "text.secondary",
          fontSize: 32,
        }}
      />
      {/* File Info */}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            mb: showProgress ? 0.5 : 0,
          }}
        >
          <Typography
            variant="body2"
            sx={{
              fontWeight: 500,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: 1,
            }}
          >
            {file.name}
          </Typography>
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>
            {formatFileSize(file.size)}
          </Typography>
        </Box>

        {/* Progress Bar */}
        {showProgress && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <LinearProgress
              variant={file.status === FileUploadStatus.PARSING ? "indeterminate" : "determinate"}
              value={file.progress}
              sx={{
                flex: 1,
                height: 6,
                bgcolor: "rgba(214, 152, 6, 0.2)",
                "& .MuiLinearProgress-bar": {
                  bgcolor: primaryColor,
                },
              }}
            />
            {file.status !== FileUploadStatus.PARSING && (
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  minWidth: 35
                }}>
                {file.progress}%
              </Typography>
            )}
          </Box>
        )}
        {showProgress && file.progressMessage && (
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
            {file.progressMessage}
          </Typography>
        )}

        {/* Error Message */}
        {file.status === FileUploadStatus.ERROR && file.error && (
          <Typography
            variant="caption"
            color="error"
            sx={{ display: "block", mt: 0.5 }}
          >
            {file.error}
          </Typography>
        )}
      </Box>
      {/* Status Chip */}
      <Chip
        label={statusConfig.label}
        size="small"
        icon={statusConfig.icon || undefined}
        sx={{
          bgcolor: statusConfig.bgcolor,
          color: "white",
          fontWeight: 500,
          "& .MuiChip-icon": {
            color: "white",
          },
        }}
      />
      {/* Delete Button */}
      <Tooltip
        title={
          disabled
            ? t("bulkUpload.fileStatus.cannotRemoveWhileProcessing")
            : t("bulkUpload.fileStatus.removeFile")
        }
      >
        <span>
          <IconButton
            size="small"
            onClick={() => onRemove(file.id)}
            disabled={disabled}
            sx={{
              color: "text.secondary",
              "&:hover": {
                color: "error.main",
                bgcolor: "error.light",
              },
            }}
          >
            <DeleteIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
};

export default FileItem;
