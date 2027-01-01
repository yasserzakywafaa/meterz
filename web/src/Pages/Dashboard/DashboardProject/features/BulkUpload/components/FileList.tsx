import { Box, Button, Typography } from "@mui/material";
import { CollapseRow, prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StagedFile } from "src/shared/types/bulkUpload";
import FileItem from "./FileItem";

interface FileListProps {
  files: StagedFile[];
  onRemoveFile: (fileId: string) => void;
  onClearAll: () => void;
  onStart: () => void;
  disabled: boolean;
  formatFileSize: (bytes: number) => string;
}

/** The files that were added, and the one button that starts the takeoff. */
const FileList = ({ files, onRemoveFile, onClearAll, onStart, disabled, formatFileSize }: FileListProps) => {
  const { t } = useTranslation("dashboard");
  /** Removed by the user: still in `files` while their row closes. */
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  // after files are added, the button that starts the takeoff comes into view
  const start = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  useEffect(() => {
    if (files.length > count.current) start.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    count.current = files.length;
  }, [files.length]);
  if (files.length === 0) return null;

  const total = files.reduce((sum, f) => sum + f.size, 0);
  return (
    <Box sx={{ mt: 2 }}>
      {files.map((file) => {
        const removed = removedIds.includes(file.id);
        return (
          <CollapseRow key={file.id} open={!removed} onCollapsed={() => onRemoveFile(file.id)}>
            <FileItem file={file} onRemove={(id) => setRemovedIds((ids) => [...ids, id])} disabled={removed || disabled} formatFileSize={formatFileSize} />
          </CollapseRow>
        );
      })}
      <Box ref={start} sx={{ mt: 2.5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, scrollMarginBottom: 32 }}>
        <Box sx={{ marginInlineEnd: "auto", display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" color="textSecondary">
            {t("bulkUpload.staging.files", { count: files.length })}
            {total > 0 && (
              <>
                , <bdi dir="ltr">{formatFileSize(total)}</bdi>
              </>
            )}
          </Typography>
          <Button size="small" onClick={onClearAll} disabled={disabled}>
            {t("bulkUpload.staging.clearAll")}
          </Button>
        </Box>
        <Button variant="contained" size="large" onClick={onStart} loading={disabled} sx={{ width: { xs: "100%", sm: "auto" } }}>
          {t("bulkUpload.staging.start")}
        </Button>
      </Box>
    </Box>
  );
};

export default FileList;
