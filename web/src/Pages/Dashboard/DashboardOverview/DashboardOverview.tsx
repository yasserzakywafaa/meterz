import { Box, Card, CardContent, Grid, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { Dashboard as DashboardIcon, Group as GroupIcon } from "@mui/icons-material";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useDashboardOverviewContext } from "./store/Provider";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const DashboardOverview = () => {
  const { t } = useTranslation("dashboard");
  const navigate = useNavigate();
  const {
    store: {
      state: { projectsCount, workspaceMembersCount },
    },
    manager: { setUp },
  } = useDashboardOverviewContext();
  const {
    store: {
      state: {
        auth: { user },
      },
    },
  } = useApplicationContext();

  const handleCardClick = (path: string) => {
    navigate(path);
  };

  useEffect(() => {
    setUp();
  }, []);

  return (
    <Box>
      <Box>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          {t("overview.welcomeBack", {
            name: `${user?.name.givenName} ${user?.name.familyName}`,
          })}
        </Typography>
      </Box>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <Card
            onClick={() => handleCardClick(routes.dashboard.projects.base)}
            sx={{ cursor: "pointer" }}
          >
            <CardContent>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  mb: 2
                }}>
                <DashboardIcon color="primary" sx={{ mr: 1 }} />
                <Typography variant="h6">{t("overview.totalProjects")}</Typography>
              </Box>
              <Typography variant="h4" color="primary">
                {projectsCount !== null ? projectsCount : "--"}
              </Typography>
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                {t("overview.projectsInWorkspace")}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <Card
            onClick={() => handleCardClick(routes.dashboard.workspace)}
            sx={{ cursor: "pointer" }}
          >
            <CardContent>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  mb: 2
                }}>
                <GroupIcon color="primary" sx={{ mr: 1 }} />
                <Typography variant="h6">{t("overview.workspaceMembers")}</Typography>
              </Box>
              <Typography variant="h4" color="primary">
                {workspaceMembersCount !== null ? workspaceMembersCount : "--"}
              </Typography>
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                {t("overview.workspaceMembersSubtitle")}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default DashboardOverview;
