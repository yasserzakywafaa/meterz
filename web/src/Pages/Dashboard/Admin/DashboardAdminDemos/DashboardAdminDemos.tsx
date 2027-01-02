import { Box, Link, Tab, Tabs, Typography } from "@mui/material";
import type { GridColDef } from "@mui/x-data-grid";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import type { DemoLink, DemoRun, DemoSummary } from "src/shared/types/admin";
import AdminHead from "../shared/AdminHead";
import Facts from "../shared/Facts";
import ServerGrid from "../shared/ServerGrid";
import { useAdminFormat } from "../shared/useAdminFormat";
import { useAdminData, useAdminList } from "../shared/useAdminData";
import { useListQuery } from "../shared/useListQuery";
import { useDemoText } from "./demoText";
import LinkActions from "./LinkActions";

const PHONE_RUNS = ["createdAt", "usd", "links"];
const PHONE_LINKS = ["label", "views", "actions"];

const Runs = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const say = useDemoText();
  const [query, setQuery] = useListQuery();
  const { data, loading, failed, retry } = useAdminList<DemoRun>(END_POINTS.DASHBOARD.ADMIN.DEMOS.RUNS, query);
  const columns = useMemo((): GridColDef<DemoRun>[] => {
    const right = { align: "right", headerAlign: "right" } as const;
    return [
      {
        field: "createdAt", headerName: t("admin.demos.when"), sortable: true, minWidth: 155, flex: 1.3,
        renderCell: ({ row, tabIndex }) => (
          <Link component={RouterLink} to={routes.dashboard.admin.demos.run(row.id)} tabIndex={tabIndex} variant="body2" sx={{ fontWeight: 600 }}>
            {fmt.moment(row.createdAt)}
          </Link>
        ),
      },
      { field: "files", headerName: t("admin.demos.filesRead"), minWidth: 130, renderCell: ({ row }) => say.files(row) },
      { field: "found", headerName: t("admin.demos.steelFound"), minWidth: 145, renderCell: ({ row }) => say.found(row) },
      { field: "calls", headerName: t("admin.demos.calls"), ...right, minWidth: 90, flex: 0.6, renderCell: ({ row }) => fmt.whole(row.calls) },
      { field: "tokens", headerName: t("admin.demos.tokens"), ...right, minWidth: 90, flex: 0.7, renderCell: ({ row }) => fmt.whole(row.tokensIn + row.tokensOut) },
      { field: "usd", headerName: t("admin.demos.cost"), ...right, sortable: true, minWidth: 130, flex: 0.9, renderCell: ({ row }) => say.cost(row) },
      { field: "ms", headerName: t("admin.demos.time"), ...right, sortable: true, minWidth: 90, flex: 0.6, renderCell: ({ row }) => fmt.time(row.ms) },
      { field: "links", headerName: t("admin.demos.links"), ...right, minWidth: 65, flex: 0.5, renderCell: ({ row }) => (row.links.length ? fmt.whole(row.links.length) : "–") },
      { field: "views", headerName: t("admin.demos.views"), ...right, minWidth: 80, flex: 0.6, renderCell: ({ row }) => (row.links.length ? say.views(row.links.some((l) => l.views !== null) ? row.links.reduce((sum, l) => sum + (l.views ?? 0), 0) : null) : "–") },
    ];
  }, [t, fmt]);
  return (
    <ServerGrid
      label={t("admin.demos.runs")} rows={data?.results ?? []} columns={columns} total={data?.paging.totalCount ?? 0} loading={loading} failed={!!failed} onRetry={retry}
      query={query} onQuery={setQuery} empty={t("admin.demos.noRuns")} phone={PHONE_RUNS}
    />
  );
};

const Links = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const say = useDemoText();
  const [query, setQuery] = useListQuery();
  const { data, loading, failed, retry } = useAdminList<DemoLink>(END_POINTS.DASHBOARD.ADMIN.DEMOS.LINKS, query);
  const columns = useMemo((): GridColDef<DemoLink>[] => {
    const right = { align: "right", headerAlign: "right" } as const;
    return [
      { field: "label", headerName: t("admin.demos.name"), minWidth: 110, flex: 1.6, renderCell: ({ row }) => <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}><bdi>{row.label || t("share.untitled")}</bdi></Typography> },
      { field: "steelT", headerName: t("admin.demos.steelFound"), minWidth: 145, renderCell: ({ row }) => say.steel(row) },
      { field: "views", headerName: t("admin.demos.views"), ...right, sortable: true, minWidth: 115, flex: 0.6, renderCell: ({ row }) => say.views(row.views) },
      { field: "lastViewedAt", headerName: t("admin.demos.lastView"), minWidth: 150, flex: 1.2, renderCell: ({ row }) => fmt.moment(row.lastViewedAt) },
      { field: "createdAt", headerName: t("admin.created"), sortable: true, minWidth: 120, renderCell: ({ row }) => fmt.day(row.createdAt) },
      { field: "expiresAt", headerName: t("admin.demos.until"), sortable: true, minWidth: 120, renderCell: ({ row }) => fmt.day(row.expiresAt) },
      {
        field: "run", headerName: t("admin.demos.takeoff"), minWidth: 100, flex: 0.7,
        renderCell: ({ row, tabIndex }) =>
          row.runId ? (
            <Link component={RouterLink} to={routes.dashboard.admin.demos.run(row.runId)} tabIndex={tabIndex} variant="body2">
              {t("admin.demos.details")}
            </Link>
          ) : (
            t("admin.demos.notNoted")
          ),
      },
      { field: "actions", headerName: t("admin.demos.link"), minWidth: 170, renderCell: ({ row, tabIndex }) => <LinkActions id={row.id} tabIndex={tabIndex} /> },
    ];
  }, [t, fmt]);
  return (
    <ServerGrid
      label={t("admin.demos.links")} rows={data?.results ?? []} columns={columns} total={data?.paging.totalCount ?? 0} loading={loading} failed={!!failed} onRetry={retry}
      query={query} onQuery={setQuery} search={t("admin.demos.searchLinks")} empty={t("admin.demos.noLinks")} phone={PHONE_LINKS}
    />
  );
};

/** What visitors did in the public demo: every takeoff with its AI cost, and every link they made. */
const DashboardAdminDemos = ({ view }: { view: "runs" | "links" }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const { data: sum } = useAdminData<DemoSummary>(END_POINTS.DASHBOARD.ADMIN.DEMOS.SUMMARY);
  const { base, links } = routes.dashboard.admin.demos;
  const counted = (n: number) => (sum?.countedSince ? fmt.whole(n) : "–");
  return (
    <Box data-admin="demos">
      <AdminHead title={t("admin.demos.title")} subtitle={t("admin.demos.subtitle")} />
      {sum && (
        <Box component="section" aria-label={t("admin.demos.days", { count: sum.days })}>
          <Typography component="h2" sx={{ fontWeight: 600, mb: 1 }}>
            {t("admin.demos.days", { count: sum.days })}
          </Typography>
          <Facts
            facts={[
              { label: t("admin.demos.visits"), value: counted(sum.visits) },
              { label: t("admin.demos.runs"), value: fmt.whole(sum.takeoffs) },
              { label: t("admin.demos.linksMade"), value: counted(sum.links) },
              { label: t("admin.demos.linkViews"), value: counted(sum.views) },
              { label: t("admin.demos.cost"), value: fmt.usd(sum.usd), note: t("admin.demos.callsTokens", { count: sum.calls, calls: fmt.whole(sum.calls), tokens: fmt.whole(sum.tokens) }) },
            ]}
          />
          <Typography variant="body2" color="textSecondary" sx={{ mt: -2, mb: 3, maxWidth: "90ch" }}>
            {sum.countedSince ? t("admin.demos.countedSince", { date: fmt.day(sum.countedSince) }) : t("admin.demos.notCountedYet")}
          </Typography>
        </Box>
      )}
      <Tabs value={view} aria-label={t("admin.demos.title")} sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="runs" label={t("admin.demos.runs")} component={RouterLink} to={base} />
        <Tab value="links" label={t("admin.demos.links")} component={RouterLink} to={links} />
      </Tabs>
      {view === "runs" ? <Runs key="runs" /> : <Links key="links" />}
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5, maxWidth: "90ch" }}>
        {t(view === "runs" ? "admin.demos.costNote" : "admin.demos.viewsNote")}
      </Typography>
    </Box>
  );
};

export default DashboardAdminDemos;
