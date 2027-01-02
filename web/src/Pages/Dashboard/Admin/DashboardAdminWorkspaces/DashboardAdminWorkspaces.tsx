import { Box, Link, Typography } from "@mui/material";
import type { GridColDef } from "@mui/x-data-grid";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import type { AdminWorkspace } from "src/shared/types/admin";
import AdminHead from "../shared/AdminHead";
import ServerGrid from "../shared/ServerGrid";
import { useAdminFormat } from "../shared/useAdminFormat";
import { useAdminList } from "../shared/useAdminData";
import { useListQuery } from "../shared/useListQuery";

const PHONE = ["name", "members", "projects"];

/** Every workspace, with the way to its members and its projects. */
const DashboardAdminWorkspaces = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const [query, setQuery] = useListQuery();
  const { data, loading, failed, retry } = useAdminList<AdminWorkspace>(END_POINTS.DASHBOARD.ADMIN.WORKSPACES, query);

  const columns = useMemo((): GridColDef<AdminWorkspace>[] => {
    const count = (n: number, to: string, name: string, label: string, tabIndex: number) =>
      n ? (
        <Link component={RouterLink} to={to} state={{ name }} tabIndex={tabIndex} variant="body2" aria-label={label}>
          {fmt.whole(n)}
        </Link>
      ) : (
        fmt.whole(0)
      );
    return [
      { field: "name", headerName: t("admin.workspaces.name"), sortable: true, minWidth: 150, flex: 2, renderCell: ({ row }) => <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}><bdi>{row.name || t("admin.unnamed")}</bdi></Typography> },
      {
        field: "owner", headerName: t("admin.workspaces.owner"), minWidth: 220, flex: 2,
        renderCell: ({ row: { owner }, tabIndex }) =>
          owner ? (
            <Box sx={{ minWidth: 0 }}>
              <Link component={RouterLink} to={routes.dashboard.user.userById(owner.id)} tabIndex={tabIndex} variant="body2" noWrap sx={{ display: "block" }}>
                <bdi>{owner.name || owner.email || t("admin.unnamed")}</bdi>
              </Link>
              {owner.name && (
                <Typography variant="caption" color="textSecondary" noWrap sx={{ display: "block" }}>
                  <bdi>{owner.email}</bdi>
                </Typography>
              )}
            </Box>
          ) : (
            "–"
          ),
      },
      {
        field: "members", headerName: t("admin.workspaces.members"), align: "right", headerAlign: "right", minWidth: 90, flex: 0.8,
        renderCell: ({ row, tabIndex }) => count(row.members, routes.dashboard.admin.users.ofWorkspace(row.id), row.name, t("admin.workspaces.seeMembers", { name: row.name }), tabIndex),
      },
      {
        field: "projects", headerName: t("admin.workspaces.projects"), align: "right", headerAlign: "right", minWidth: 90, flex: 0.8,
        renderCell: ({ row, tabIndex }) => count(row.projects, routes.dashboard.admin.projects.ofWorkspace(row.id), row.name, t("admin.workspaces.seeProjects", { name: row.name }), tabIndex),
      },
      { field: "createdAt", headerName: t("admin.created"), sortable: true, minWidth: 130, renderCell: ({ row }) => fmt.day(row.createdAt) },
    ];
  }, [t, fmt]);

  return (
    <Box data-admin="workspaces">
      <AdminHead title={t("admin.workspaces.title")} subtitle={t("admin.workspaces.subtitle")} />
      <ServerGrid
        label={t("admin.workspaces.title")} rows={data?.results ?? []} columns={columns} total={data?.paging.totalCount ?? 0} loading={loading} failed={!!failed} onRetry={retry}
        query={query} onQuery={setQuery} search={t("admin.workspaces.search")} empty={t("admin.workspaces.empty")} phone={PHONE}
      />
    </Box>
  );
};

export default DashboardAdminWorkspaces;
