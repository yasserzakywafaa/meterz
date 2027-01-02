import { Box, CircularProgress, Tab, Tabs } from "@mui/material";
import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useParams } from "react-router-dom";

import { routes } from "src/application/routes";
import AdminHead from "../shared/AdminHead";
import { SETTINGS_TABS } from "./settingsTabs";

/** Everything an admin can set up, one tab each; a single one needs no tabs. */
const DashboardAdminSettings = () => {
  const { t } = useTranslation("dashboard");
  const { tab } = useParams();
  // once a tab here: they are looked at, not set up, and have their own page
  if (tab === "prices") return <Navigate to={routes.dashboard.marketPrices} replace />;
  const shown = SETTINGS_TABS.find((x) => x.id === tab);
  if (!shown) return <Navigate to={routes.dashboard.admin.settings(SETTINGS_TABS[0].id)} replace />;
  return (
    <Box data-admin="settings">
      <AdminHead title={t("admin.settings.title")} subtitle={t("admin.settings.subtitle")} />
      {SETTINGS_TABS.length > 1 && <Tabs value={shown.id} variant="scrollable" scrollButtons={false} aria-label={t("admin.settings.title")} sx={{ mb: 3, borderBottom: 1, borderColor: "divider" }}>
        {SETTINGS_TABS.map(({ id }) => (
          <Tab key={id} value={id} label={t(`admin.settings.tabs.${id}`)} component={RouterLink} to={routes.dashboard.admin.settings(id)} />
        ))}
      </Tabs>}
      <Suspense fallback={<Box sx={{ py: 10, display: "grid", placeItems: "center" }}><CircularProgress /></Box>}>
        <shown.Content embedded />
      </Suspense>
    </Box>
  );
};

export default DashboardAdminSettings;
