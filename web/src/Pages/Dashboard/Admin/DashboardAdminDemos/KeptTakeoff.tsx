import { Alert, Box, Button, CircularProgress } from "@mui/material";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";

import END_POINTS from "src/application/shared/endpoints";
import { BulkUploadContextProvider, Quantities, type TakeoffConnection, useBulkUploadContext } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { useAdminData } from "../shared/useAdminData";

const Shown = ({ data }: { data: AggregatedBoqResult }) => {
  const { store, manager } = useBulkUploadContext();
  const { aggregatedResult: result } = store.state;
  useEffect(() => manager.showResult(data), [data]);
  return result && <Quantities result={result} />;
};

/** A demo takeoff as its visitor saw it: the quantities page itself, to look at only. */
const KeptTakeoff = ({ runId }: { runId: string }) => {
  const { t } = useTranslation("dashboard");
  const { data, failed, retry } = useAdminData<AggregatedBoqResult>(END_POINTS.DASHBOARD.ADMIN.DEMOS.RESULT(runId));
  const connection = useMemo<TakeoffConnection>(
    () => ({ endpoints: END_POINTS.DASHBOARD.QTO, limits: { maxFiles: 0, maxTotalMB: 0 }, readOnly: true, findJob: async () => null, rememberJob: () => undefined }),
    [],
  );
  if (failed)
    return (
      <Alert severity={failed === "gone" ? "info" : "error"} sx={{ mb: 3 }} action={failed === "gone" ? undefined : <Button size="small" color="inherit" onClick={retry}>{t("admin.retry")}</Button>}>
        {t(failed === "gone" ? "admin.demos.notKept" : "admin.loadFailed")}
      </Alert>
    );
  if (!data)
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress aria-label={t("admin.demos.run")} />
      </Box>
    );
  return (
    <BulkUploadContextProvider connection={connection}>
      <Shown data={data} />
    </BulkUploadContextProvider>
  );
};

export default KeptTakeoff;
