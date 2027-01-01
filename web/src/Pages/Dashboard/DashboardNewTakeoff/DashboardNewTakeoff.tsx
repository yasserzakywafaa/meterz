import { Button, Container, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { BulkUploadContextProvider, BulkUploadFeature, projectNameFrom, type TakeoffConnection } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";
import { PROJECT_LIMITS } from "src/Pages/Dashboard/DashboardProject/projectTakeoffConnection";
import { createProject } from "./createProject";
import { sendFiles } from "./filesOnTheWay";

/** A new takeoff: drop the drawings. The project is made from them and named after them; the takeoff runs there. */
const DashboardNewTakeoff = () => {
  const { t } = useTranslation("dashboard");
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const untitled = t("project.untitledProject");

  const connection = useMemo<TakeoffConnection>(
    () => ({
      endpoints: END_POINTS.DASHBOARD.QTO,
      limits: PROJECT_LIMITS,
      rememberJob: () => {},
      findJob: async () => null,
      startElsewhere: async (files) => {
        const projectId = await createProject({ name: projectNameFrom(files.map((f) => f.name)) || untitled }, "new_takeoff");
        sendFiles(projectId, files);
        navigate(routes.dashboard.projects.projectById(projectId));
      },
    }),
    [navigate, untitled],
  );

  const startEmpty = async () => {
    setCreating(true);
    try {
      navigate(routes.dashboard.projects.projectById(await createProject({ name: untitled }, "empty_project")));
    } catch {
      Notify({ content: t("bulkUpload.errors.projectFailed"), type: ToastTypes.Error });
      setCreating(false);
    }
  };

  return (
    <Container maxWidth="xl" sx={{ margin: 0 }}>
      <Typography variant="h4" component="h1">
        {t("newTakeoff.title")}
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 3 }}>
        {t("newTakeoff.subtitle")}
      </Typography>
      <BulkUploadContextProvider connection={connection}>
        <BulkUploadFeature />
      </BulkUploadContextProvider>
      <Button onClick={startEmpty} loading={creating} sx={{ mt: 2 }}>
        {t("newTakeoff.withoutDrawings")}
      </Button>
    </Container>
  );
};

export default DashboardNewTakeoff;
