import { Box, Chip, Link, Typography } from "@mui/material";
import type { GridColDef } from "@mui/x-data-grid";
import { createMorphRow, MorphNameLink } from "@yasserzakywafaa/client-core/web/motion/grid";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import type { AdminProject } from "src/shared/types/admin";
import { ProjectStatus } from "src/shared/types/project";
import AdminHead from "../shared/AdminHead";
import ServerGrid from "../shared/ServerGrid";
import { useAdminFormat } from "../shared/useAdminFormat";
import { useAdminList } from "../shared/useAdminData";
import { useListQuery } from "../shared/useListQuery";

const SLOTS = { row: createMorphRow(routes.dashboard.projects.projectById) };
const PHONE = ["name", "workspace"];

/** Every project of every workspace. An admin can open each of them. */
const DashboardAdminProjects = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const [query, setQuery] = useListQuery();
  const { data, loading, failed, retry } = useAdminList<AdminProject>(END_POINTS.DASHBOARD.ADMIN.PROJECTS.GET_ALL_PROJECTS, query);
  const total = data?.paging.totalCount ?? 0;

  const columns = useMemo(
    (): GridColDef<AdminProject>[] => [
      {
        field: "name", headerName: t("admin.projects.name"), sortable: true, minWidth: 200, flex: 2,
        renderCell: ({ row, tabIndex }) => <MorphNameLink to={routes.dashboard.projects.projectById(row.id)} name={row.name || t("admin.unnamed")} tabIndex={tabIndex} />,
      },
      {
        field: "workspace", headerName: t("admin.projects.workspace"), minWidth: 130, flex: 1.5,
        renderCell: ({ row: { workspace }, tabIndex }) =>
          workspace ? (
            <Link component={RouterLink} to={routes.dashboard.admin.projects.ofWorkspace(workspace.id)} tabIndex={tabIndex} variant="body2" noWrap>
              <bdi>{workspace.name || t("admin.unnamed")}</bdi>
            </Link>
          ) : (
            "–"
          ),
      },
      {
        field: "owner", headerName: t("admin.projects.owner"), minWidth: 140, flex: 1.2,
        renderCell: ({ row: { owner }, tabIndex }) =>
          owner ? (
            <Link component={RouterLink} to={routes.dashboard.user.userById(owner.id)} tabIndex={tabIndex} variant="body2" noWrap>
              <bdi>{owner.name || owner.email || t("admin.unnamed")}</bdi>
            </Link>
          ) : (
            "–"
          ),
      },
      { field: "lines", headerName: t("admin.projects.lines"), align: "right", headerAlign: "right", minWidth: 100, flex: 0.7, renderCell: ({ row }) => (row.lines ? fmt.whole(row.lines) : "–") },
      { field: "steelT", headerName: t("admin.steelT"), align: "right", headerAlign: "right", minWidth: 90, flex: 0.7, renderCell: ({ row }) => (row.steelT ? fmt.figure(row.steelT) : "–") },
      { field: "concreteM3", headerName: t("admin.concreteM3"), align: "right", headerAlign: "right", minWidth: 110, flex: 0.7, renderCell: ({ row }) => (row.concreteM3 ? fmt.figure(row.concreteM3) : "–") },
      { field: "updatedAt", headerName: t("admin.changed"), sortable: true, minWidth: 120, renderCell: ({ row }) => fmt.day(row.updatedAt) },
      { field: "createdAt", headerName: t("admin.created"), sortable: true, minWidth: 120, renderCell: ({ row }) => fmt.day(row.createdAt) },
      {
        field: "status", headerName: t("admin.projects.status"), minWidth: 100, flex: 0.7,
        renderCell: ({ row }) => <Chip size="small" color={row.status === ProjectStatus.active ? "success" : "default"} label={t(`projects.statusValues.${row.status === ProjectStatus.inactive ? "inactive" : "active"}`)} />,
      },
    ],
    [t, fmt],
  );

  const narrowedTo = query.workspace || query.user;
  return (
    <Box data-admin="projects">
      <AdminHead
        title={t("admin.projects.title")}
        subtitle={t("admin.projects.subtitle")}
        narrowed={narrowedTo ? { label: t(query.workspace ? "admin.projects.ofWorkspace" : "admin.projects.ofUser", { name: data?.of || "…", interpolation: { escapeValue: false } }), onClear: () => setQuery({ workspace: "", user: "" }) } : undefined}
      />
      <ServerGrid
        label={t("admin.projects.title")} rows={data?.results ?? []} columns={columns} total={total} loading={loading} failed={!!failed} onRetry={retry}
        query={query} onQuery={setQuery} search={t("admin.projects.search")} empty={t("admin.projects.empty")} phone={PHONE} slots={SLOTS}
      />
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5 }}>
        {t("admin.projects.figures")}
      </Typography>
    </Box>
  );
};

export default DashboardAdminProjects;
