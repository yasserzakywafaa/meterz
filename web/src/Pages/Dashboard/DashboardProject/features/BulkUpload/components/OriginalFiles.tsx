import DownloadIcon from "@mui/icons-material/Download";
import { Button, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";

/** The uploaded files, to download again. They are kept with the takeoff. */
const OriginalFiles = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const { shown, results } = store.state;
  const files = (shown && results[shown]?.job?.files) || [];
  if (!files.length) return null;
  return (
    <div data-original-files={files.length}>
      <Typography variant="h6" component="h4" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.originals.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "70ch", mb: 1 }}>
        {t("bulkUpload.originals.hint")}
      </Typography>
      {files.map((f, i) => (
        <Button key={i} size="small" startIcon={<DownloadIcon />} onClick={() => manager.downloadOriginal(i + 1)} sx={{ display: "flex", justifyContent: "flex-start", textAlign: "start", textTransform: "none" }}>
          <span style={{ overflowWrap: "anywhere" }}>
            <bdi>{f.name}</bdi> (<bdi>{manager.formatFileSize(f.size)}</bdi>)
          </span>
        </Button>
      ))}
    </div>
  );
};

export default OriginalFiles;
