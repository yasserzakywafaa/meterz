import { Box } from "@mui/material";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";
import { createMorphRow } from "@yasserzakywafaa/client-core/web/motion/grid";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { routes } from "src/application/routes";
import AdminHead from "../shared/AdminHead";
import ServerGrid from "../shared/ServerGrid";
import { useListQuery } from "../shared/useListQuery";
import { getDashboardUsersDataGridConfig } from "./features/dataGridConfig";
import { useDashboardUsersContext } from "./store/Provider";

const SLOTS = { row: createMorphRow(routes.dashboard.user.userById) };
const PHONE = ["user", "status"];

const DashboardUsers = () => {
  const { t, i18n } = useTranslation("dashboard");
  const {
    store: {
      state: { isFetching, users, paging },
    },
    manager: { handleGetUsersByPage },
  } = useDashboardUsersContext();
  const [query, setQuery] = useListQuery();
  const { page, size, q, workspace } = query;
  const workspaceName = (useLocation().state as { name?: string } | null)?.name;
  const config = getDashboardUsersDataGridConfig(users, t, localeFromLanguage(i18n.language));

  useEffect(() => {
    handleGetUsersByPage(page, size, { ...(q ? { q } : {}), ...(workspace ? { workspaceId: workspace } : {}) });
  }, [page, size, q, workspace]);

  return (
    <Box data-admin="users">
      <AdminHead
        title={t("admin.users.title")}
        subtitle={t("admin.users.subtitle")}
        narrowed={workspace ? { label: workspaceName ? t("admin.users.ofWorkspace", { name: workspaceName, interpolation: { escapeValue: false } }) : t("admin.users.ofOneWorkspace"), onClear: () => setQuery({ workspace: "" }) } : undefined}
      />
      <ServerGrid
        label={t("admin.users.title")}
        rows={config.rows}
        columns={config.columns}
        total={paging.totalCount ?? 0}
        loading={isFetching}
        query={query}
        onQuery={setQuery}
        search={t("admin.users.search")}
        empty={t("admin.users.empty")}
        phone={PHONE}
        slots={SLOTS}
      />
    </Box>
  );
};

export default DashboardUsers;
