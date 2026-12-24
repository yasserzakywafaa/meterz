import { AnimatedNumber, AvatarStack } from "@yasserzakywafaa/client-core/web/motion";
import { Avatar, Box, Card, CardContent, Grid, Tooltip, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { Dashboard as DashboardIcon, Group as GroupIcon } from "@mui/icons-material";
import { getUserFullName } from "src/shared/utils/getUserDisplayName";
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
      state: { projectsCount, workspaceMembersCount, members },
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
        <Typography variant="h4" component="h1" sx={{ mb: 3 }}>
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
                <DashboardIcon color="primary" sx={{ marginInlineEnd: 1 }} />
                <Typography variant="h6">{t("overview.totalProjects")}</Typography>
              </Box>
              <Typography variant="h4">
                {projectsCount !== null ? <AnimatedNumber value={projectsCount} animateOnMount /> : "--"}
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
                <GroupIcon color="primary" sx={{ marginInlineEnd: 1 }} />
                <Typography variant="h6">{t("overview.workspaceMembers")}</Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                <Typography variant="h4">
                  {workspaceMembersCount !== null ? <AnimatedNumber value={workspaceMembersCount} animateOnMount /> : "--"}
                </Typography>
                {members.length > 1 && (
                  <AvatarStack label={t("overview.workspaceMembers")}>
                    {members.slice(0, 6).map((member) => (
                      <Tooltip key={member._id} placement="top" title={getUserFullName(member, "")}>
                        <Avatar src={member.picture} alt="" sx={{ width: 32, height: 32, fontSize: "0.875rem" }}>
                          {member.name?.givenName?.charAt(0)}
                        </Avatar>
                      </Tooltip>
                    ))}
                  </AvatarStack>
                )}
              </Box>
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
