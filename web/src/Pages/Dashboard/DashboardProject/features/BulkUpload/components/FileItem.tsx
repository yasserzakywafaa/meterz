import { Box, Chip, CircularProgress, IconButton, Tooltip, Typography } from "@mui/material";
import { FileUploadStatus, StagedFile } from "src/shared/types/bulkUpload";

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DeleteIcon from "@mui/icons-material/Delete";
import ErrorIcon from "@mui/icons-material/Error";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import { useTranslation } from "react-i18next";

interface FileItemProps {
  file: StagedFile;
  onRemove: (fileId: string) => void;
  disabled: boolean;
  formatFileSize: (bytes: number) => string;
}

const busy = <CircularProgress color="inherit" size={12} thickness={6} />;
const STATUS = {
  [FileUploadStatus.PENDING]: { key: "pending", color: "default", icon: undefined },
  [FileUploadStatus.UPLOADING]: { key: "uploading", color: "info", icon: busy },
  [FileUploadStatus.PARSING]: { key: "parsing", color: "info", icon: busy },
  [FileUploadStatus.PARSED]: { key: "parsed", color: "success", icon: <CheckCircleIcon /> },
  [FileUploadStatus.ERROR]: { key: "error", color: "error", icon: <ErrorIcon /> },
} as const;

/** A staged file and where it is. How far the whole takeoff is stands once, in the progress panel. */
const FileItem = ({ file, onRemove, disabled, formatFileSize }: FileItemProps) => {
  const { t } = useTranslation("dashboard");
  const { key, color, icon } = STATUS[file.status];
  const failed = file.status === FileUploadStatus.ERROR;
  const tone = failed ? "error.main" : file.status === FileUploadStatus.PARSED ? "success.main" : undefined;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: { xs: 1, sm: 2 },
        p: 1.5,
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: tone ?? "divider",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <InsertDriveFileIcon sx={{ color: tone ?? "text.secondary", fontSize: 32 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" noWrap title={file.name} dir="auto" sx={{ fontWeight: 500, textAlign: "start" }}>
          {file.name}
        </Typography>
        {/* a takeoff followed again after a reload knows the names only */}
        {file.size > 0 && (
          <Typography variant="caption" color="textSecondary" component="div">
            <bdi dir="ltr">{formatFileSize(file.size)}</bdi>
          </Typography>
        )}
        {failed && file.error && (
          <Typography variant="caption" color="error" component="div" sx={{ mt: 0.5 }}>
            {file.error}
          </Typography>
        )}
      </Box>
      <Chip label={t(`bulkUpload.fileStatus.${key}`)} size="small" icon={icon} color={color} data-file-status={key} />
      <Tooltip title={t(disabled ? "bulkUpload.fileStatus.cannotRemoveWhileProcessing" : "bulkUpload.fileStatus.removeFile")}>
        <span>
          <IconButton
            size="small"
            aria-label={t("bulkUpload.fileStatus.removeFile")}
            onClick={() => onRemove(file.id)}
            disabled={disabled}
            sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}
          >
            <DeleteIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
};

export default FileItem;
