import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { routes } from "src/application/routes";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { createProject } from "src/Pages/Dashboard/DashboardNewTakeoff/createProject";
import { takeKeptResult } from "src/Pages/Demo/keptResult";

/** A demo takeoff kept before signing in becomes a project as soon as there is a workspace for it. */
export const useKeptDemoResult = (workspaceId?: string): void => {
  const { t } = useTranslation("dashboard");
  const navigate = useNavigate();

  useEffect(() => {
    const waiting = workspaceId ? takeKeptResult() : null;
    if (!waiting) return;
    const { kept, back } = waiting;
    createProject({ name: kept.name || t("project.untitledProject"), boq: kept.boq }, "demo").then(
      (projectId) => {
        Notify({ content: t("newTakeoff.demoKept"), type: ToastTypes.Success });
        navigate(routes.dashboard.projects.projectById(projectId));
      },
      () => {
        back();
        Notify({ content: t("newTakeoff.demoNotKept"), type: ToastTypes.Error });
      },
    );
  }, [workspaceId]);
};
