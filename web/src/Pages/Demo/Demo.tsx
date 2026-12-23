import { Alert, Box, Button, Paper, Typography } from "@mui/material";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useRegisterModalContext } from "src/components/Modals/RegisterModal/store/Provider";
import Page from "src/components/shared/Page/Page";
import { Scene } from "src/components/shared/Scene";
import {
  BulkUploadContextProvider,
  BulkUploadFeature,
  useBulkUploadContext,
} from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import { trackEvent } from "src/shared/utils/ga4";

const DemoTakeoff = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();
  const {
    store: { state: app },
  } = useApplicationContext();
  const {
    store: { handleToggleRegisterModal },
  } = useRegisterModalContext();
  const {
    store: {
      state: { currentStep, isProcessing },
    },
  } = useBulkUploadContext();
  const signedIn = app.auth.isAuthenticated;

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
          <Typography variant="h1" sx={{ fontSize: { xs: "1.75rem", sm: "2.5rem" }, mb: 1.5 }}>
            {t("demo.title")}
          </Typography>
          <Typography color="textSecondary" sx={{ maxWidth: 640 }}>
            {t("demo.subtitle")}
          </Typography>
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

      {currentStep === "stage" && isProcessing && (
        <Alert severity="info" role="status" sx={{ mt: 3 }}>
          {t("demo.wait")}
        </Alert>
      )}

      {currentStep === "results" && (
        <Paper
          variant="outlined"
          sx={{
            p: 3,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
            borderColor: "primary.main",
          }}
        >
          <Box sx={{ flex: "1 1 320px" }}>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
              {t("demo.cta.title")}
            </Typography>
            {!signedIn && (
              <Typography variant="body2" color="textSecondary">
                {t("demo.cta.body")}
              </Typography>
            )}
          </Box>
          <Button
            variant="contained"
            size="large"
            onClick={() => {
              trackEvent("cta_click", { cta: signedIn ? "demo_projects" : "demo_sign_up", source: "demo" });
              if (signedIn) navigate(routes.dashboard.projects.base);
              else handleToggleRegisterModal();
            }}
          >
            {signedIn ? t("demo.cta.dashboard") : t("demo.cta.button")}
          </Button>
        </Paper>
      )}
    </>
  );
};

/** Public takeoff at /demo: upload, review, results. No login, no project. */
const DemoPage = () => {
  const { t } = useTranslation("page");
  return (
    <Page title={t("demo.pageTitle")} className="demo-page">
      <BulkUploadContextProvider demo>
        <DemoTakeoff />
      </BulkUploadContextProvider>
    </Page>
  );
};

export default DemoPage;
