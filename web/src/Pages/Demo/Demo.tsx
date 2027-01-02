import { Alert, Box, Typography } from "@mui/material";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import { useApplicationContext } from "src/application/store/Provider";
import { useRegisterModalContext } from "src/components/Modals/RegisterModal/store/Provider";
import Page from "src/components/shared/Page/Page";
import { Scene } from "src/components/shared/Scene";
import {
  BulkUploadContextProvider,
  BulkUploadFeature,
  MyLinks,
  useBulkUploadContext,
} from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import { useCountOnce } from "src/shared/hooks/useCountOnce";
import { trackEvent } from "src/shared/utils/ga4";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { demoTakeoffConnection } from "./demoTakeoffConnection";
import { keepResult } from "./keptResult";

const DemoTakeoff = () => {
  const { t } = useTranslation("page");
  const {
    store: {
      state: { currentStep },
    },
  } = useBulkUploadContext();

  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (currentStep !== "stage") trackEvent("demo_step", { step: currentStep });
  }, [currentStep]);

  return (
    <>
      <Box
        sx={{
          textAlign: "start",
          mb: 4,
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: currentStep === "stage" ? "minmax(0, 7fr) minmax(0, 5fr)" : "minmax(0, 1fr)" },
          columnGap: 6,
          alignItems: "center",
        }}
      >
        <Box>
          <Typography variant="h1" sx={currentStep === "stage" ? { fontSize: { xs: "1.75rem", sm: "2.5rem" }, mb: 1.5 } : { fontSize: "1.25rem" }}>
            {t("demo.title")}
          </Typography>
          {currentStep === "stage" && (
            <Typography color="textSecondary" sx={{ maxWidth: 640 }}>
              {t("demo.subtitle")}
            </Typography>
          )}
        </Box>
        {currentStep === "stage" && (
          <Box sx={{ display: { xs: "none", md: "block" }, height: 220 }}>
            <Scene name="files" layout="box" />
          </Box>
        )}
      </Box>

      {currentStep === "stage" && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {t("demo.publicNotice")}
        </Alert>
      )}

      <BulkUploadFeature />
      {currentStep === "stage" && <MyLinks />}
    </>
  );
};

/** Public takeoff at /demo: the same takeoff as in a project, connected to the demo (no login, nothing saved). */
const DemoPage = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();
  const { isAuthenticated: signedIn } = useApplicationContext().store.state.auth;
  const { handleToggleRegisterModal } = useRegisterModalContext().store;
  useCountOnce(END_POINTS.DEMO.VISITS);
  const limitsHint = t("demo.fileLimits");
  const label = t(signedIn ? "demo.cta.projects" : "demo.cta.keep");
  const open = useRef<(result: AggregatedBoqResult) => void>(() => {});
  // kept in this browser; the dashboard makes a project of it, at once or after signing up
  open.current = (result) => {
    keepResult(result);
    trackEvent("cta_click", { cta: signedIn ? "demo_projects" : "demo_sign_up", source: "demo" });
    if (signedIn) navigate(routes.dashboard.projects.base);
    else handleToggleRegisterModal();
  };
  const connection = useMemo(() => demoTakeoffConnection(limitsHint, { label, open: (result) => open.current(result) }), [limitsHint, label]);
  return (
    <Page title={t("demo.pageTitle")} className="demo-page">
      <BulkUploadContextProvider connection={connection}>
        <DemoTakeoff />
      </BulkUploadContextProvider>
    </Page>
  );
};

export default DemoPage;
