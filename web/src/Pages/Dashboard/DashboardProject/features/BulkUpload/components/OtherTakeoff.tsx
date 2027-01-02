import { Alert, Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import { dayOf } from "src/shared/utils/dayOf";
import { useBulkUploadContext } from "../store/Provider";

/** A project keeps its last takeoff and the one in its bill of quantities. When they differ, this says which one is shown. */
const OtherTakeoff = () => {
  const { t, i18n } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const { shown, other, isProcessing } = store.state;
  const found = shown && other[shown];
  if (!found) return null;
  const which = found.newer ? "saved" : "last";
  return (
    <Alert
      severity="info"
      sx={{ mb: 2, flexWrap: "wrap", "& .MuiAlert-message": { flex: "1 1 220px" } }}
      data-other-takeoff={which}
      action={
        <Button size="small" color="inherit" onClick={manager.openOther} loading={isProcessing}>
          {t(`bulkUpload.other.${which}.open`)}
        </Button>
      }
    >
      {t(`bulkUpload.other.${which}.text`, { date: dayOf(found.job.createdAt, i18n.language) })}
    </Alert>
  );
};

export default OtherTakeoff;
