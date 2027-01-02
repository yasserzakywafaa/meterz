import { Box, Button, Stack, Typography } from "@mui/material";
import { DataGrid, GridPaginationModel } from "@mui/x-data-grid";

import { createMorphRow } from "@yasserzakywafaa/client-core/web/motion/grid";
import { dataGridStyle } from "src/application/shared/themes";
import { getDashboardProjectsDataGridConfig } from "./features/dataGridConfig";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useDashboardProjectsContext } from "./store/Provider";
import { SharedLinks, useShares } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";

const MorphRow = createMorphRow(routes.dashboard.projects.projectById);

const DashboardProjects = () => {
  const { t, i18n } = useTranslation("dashboard");
  const locale = localeFromLanguage(i18n.language);
  const navigate = useNavigate();
  const [shares, setShares] = useShares();
  const {
    store: {
      state: { isFetching, projects, paging },
    },
    manager: { setUp, handleGetProjectsByPage },
  } = useDashboardProjectsContext();

  const inWorkspace = !!useApplicationContext().store.state.auth.user?.workspaceId;
  const config = getDashboardProjectsDataGridConfig(projects, t, locale, inWorkspace);

  const handlePaginationModelChange = (model: GridPaginationModel) => {
    const pageNumber = model.page + 1;
    const pageSize = model.pageSize;
    handleGetProjectsByPage(pageNumber, pageSize);
  };

  const handleNewTakeoffClick = () => {
    navigate(routes.dashboard.projects.create);
  };

  useEffect(() => {
    setUp();
  }, []);

  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Stack spacing={2}>
          <Typography variant="h4" component="h1" gutterBottom>
            {t("projects.title")}
          </Typography>
          <Typography
            variant="body1"
            sx={{
              color: "text.secondary",
              mb: 3
            }}>
            {paging.totalCount
              ? t("projects.totalCount", { count: paging.totalCount })
              : t("projects.subtitle")}
          </Typography>
        </Stack>

        <Box sx={{
          alignSelf: "center"
        }}>
          <Button
            variant="contained"
            color="primary"
            size="large"
            onClick={handleNewTakeoffClick}
          >
            {t("newTakeoff.title")}
          </Button>
        </Box>
      </Box>
      <Box sx={{ overflowX: "auto", position: "relative", width: "100%" }}>
        <DataGrid
          slots={{ row: MorphRow }}
          showToolbar
          rows={config.rows}
          columns={config.columns}
          paginationMode="server"
          rowCount={paging.totalCount || 0}
          paginationModel={{
            page: (paging.pageNumber || 1) - 1,
            pageSize: paging.pageSize || 10,
          }}
          onPaginationModelChange={handlePaginationModelChange}
          pageSizeOptions={[10, 20, 50, 100]}
          disableRowSelectionOnClick
          disableAutosize
          disableColumnResize
          loading={isFetching}
          sx={(theme) => dataGridStyle(theme)}
        />
      </Box>
      {shares.length > 0 && (
        <Box component="section" sx={{ mt: 5 }}>
          <Typography variant="h6" component="h2">
            {t("share.mine")}
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
            {t("share.mineHint")}
          </Typography>
          <SharedLinks shares={shares} onChange={setShares} />
        </Box>
      )}
    </Box>
  );
};

export default DashboardProjects;
