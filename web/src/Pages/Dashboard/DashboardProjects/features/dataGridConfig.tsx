import { Box, Chip, Typography } from "@mui/material";
import { Project, ProjectStatus } from "src/shared/types/project";

import DataGridRowActionsMenu from "./dataGridRowActionsMenu";
import { GridColDef } from "@mui/x-data-grid";
import { MorphNameLink } from "@yasserzakywafaa/client-core/web/motion/grid";
import { routes } from "src/application/routes";
import { formatLocalizedDate } from "@yasserzakywafaa/client-core";

export interface DashboardProjectsGridFields {
  id: string;
  name: string;
  createdAt: string;
  status: ProjectStatus;
  /** of a workspace; otherwise only the person who made it sees it */
  shared: boolean;
}

export interface DashboardProjectsGridResult {
  rows: DashboardProjectsGridFields[];
  columns: GridColDef<DashboardProjectsGridFields>[];
}

export const getDashboardProjectsDataGridConfig = (
  projects: Project[],
  t: (key: string) => string,
  locale: string,
  inWorkspace: boolean,
): DashboardProjectsGridResult => {
  if (!projects || projects.length === 0) return { rows: [], columns: [] };

  const rows: DashboardProjectsGridFields[] = projects.map((project) => {
    return {
      id: project._id || "",
      name: project.name || "",
      createdAt: formatLocalizedDate(
        project.createdAt || new Date(),
        locale,
        {
          year: "numeric",
          month: "short",
          day: "numeric",
        },
      ),
      status: project.status || ProjectStatus.active,
      shared: !!project.workspaceId,
    };
  });

  const columns: GridColDef<(typeof rows)[number]>[] = [
    {
      field: "id",
      headerName: t("projects.columnProject"),
      editable: false,
      sortable: true,
      minWidth: 250,
      flex: 1,
      description: t("projects.columnProjectDescription"),
      valueGetter: (value, row) => row.name,
      renderCell: (params) => {
        const project = params.row;
        const projectId = project.id || "";
        const displayId =
          projectId.length > 8
            ? `#${projectId.slice(-6).toUpperCase()}`
            : `#${projectId.toUpperCase()}`;

        return (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
              gap: 1.5,
              height: "100%"
            }}>
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                height: "100%"
              }}>
              <MorphNameLink
                to={routes.dashboard.projects.projectById(project.id)}
                name={project.name}
                tabIndex={params.tabIndex}
              />
              <Typography variant="caption" sx={{
                color: "text.secondary"
              }}>
                {t("projects.idLabel")} {displayId}
              </Typography>
            </Box>
          </Box>
        );
      },
    },
    {
      field: "boq",
      headerName: t("projects.columnBoq"),
      editable: false,
      sortable: false,
      minWidth: 70,
      flex: 0,
      description: t("projects.columnBoqDescription"),
      renderCell: (params) => {
        const project = projects.find((p) => p._id === params.row.id);
        const hasBoq = (project?.boq?.items?.length ?? 0) > 0;
        return hasBoq ? (
          <Chip size="small" label={t("projects.boqLabel")} color="primary" variant="outlined" />
        ) : null;
      },
    },
    ...(inWorkspace
      ? [
          {
            field: "shared",
            headerName: t("projects.columnSeenBy"),
            sortable: false,
            minWidth: 130,
            flex: 1,
            display: "flex" as const,
            valueGetter: (shared: boolean) => t(shared ? "projects.seenByWorkspace" : "projects.seenByYou"),
          },
        ]
      : []),
    {
      field: "status",
      headerName: t("projects.columnStatus"),
      editable: false,
      sortable: true,
      minWidth: 100,
      flex: 1,
      display: "flex",
      description: t("projects.columnStatusDescription"),
      renderCell: (params) => (
        <Chip
          label={t(`projects.statusValues.${params.row.status}`)}
          color={
            params.row.status === ProjectStatus.active ? "success" : "error"
          }
        />
      ),
    },
    {
      field: "createdAt",
      headerName: t("projects.columnCreatedDate"),
      editable: false,
      sortable: true,
      minWidth: 120,
      flex: 1,
      display: "flex",
      description: t("projects.columnCreatedDateDescription"),
    },

    {
      field: "action",
      align: "right",
      type: "actions",
      headerName: t("projects.columnActions"),
      headerAlign: "right",
      flex: 1,
      minWidth: 100,
      editable: false,
      sortable: false,
      resizable: false,
      renderCell: (params) => <DataGridRowActionsMenu {...params} />,
    },
  ];

  return {
    rows,
    columns,
  };
};
