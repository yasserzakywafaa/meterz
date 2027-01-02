import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams } from "react-router-dom";

import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import type { DemoRunDetail } from "src/shared/types/admin";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import AdminHead from "../shared/AdminHead";
import Facts from "../shared/Facts";
import { useAdminFormat } from "../shared/useAdminFormat";
import { useAdminData } from "../shared/useAdminData";
import KeptTakeoff from "./KeptTakeoff";
import { useDemoText } from "./demoText";
import LinkActions from "./LinkActions";

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <Box component="section" sx={{ mb: 4 }}>
    <Typography variant="h6" component="h3">
      {title}
    </Typography>
    {hint && (
      <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "90ch" }}>
        {hint}
      </Typography>
    )}
    <Box sx={{ mt: 1.5 }}>{children}</Box>
  </Box>
);

// On a phone the cost stands beside the step, where it is seen without scrolling the table
const onPhone = { display: { md: "none" }, whiteSpace: "nowrap" } as const;
const onDesk = { display: { xs: "none", md: "table-cell" }, whiteSpace: "nowrap" } as const;

const Calls = ({ run }: { run: DemoRunDetail }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const say = useDemoText();
  const cost = roundToTotal(run.list.map((c) => c.usd), run.usd, 3);
  const sum = (of: "tokensIn" | "tokensOut" | "tokensThinking") => run.list.reduce((n, c) => n + c[of], 0);
  const unknown = (c: DemoRunDetail["list"][number]) => !c.usd && !c.stored && c.tokensIn + c.tokensOut > 0;
  const price = (c: DemoRunDetail["list"][number], i: number) => `${unknown(c) ? t("admin.demos.priceUnknown") : fmt.usd3(cost[i])}${c.listed ? " *" : ""}`;
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" data-calls={run.list.length}>
        <TableHead>
          <TableRow>
            <TableCell>{t("admin.demos.step")}</TableCell>
            <TableCell sx={onPhone}>{t("admin.demos.cost")}</TableCell>
            <TableCell>{t("admin.demos.model")}</TableCell>
            <TableCell align="right">{t("admin.demos.tokensIn")}</TableCell>
            <TableCell align="right">{t("admin.demos.tokensOut")}</TableCell>
            <TableCell align="right">{t("admin.demos.thinking")}</TableCell>
            <TableCell align="right">{t("admin.demos.time")}</TableCell>
            <TableCell>{t("admin.demos.answer")}</TableCell>
            <TableCell align="right" sx={onDesk}>{t("admin.demos.cost")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {run.list.map((c, i) => (
            <TableRow key={i}>
              <TableCell sx={{ minWidth: { xs: 130, md: 160 } }}>{say.pass(c.pass)}</TableCell>
              <TableCell sx={onPhone}>{price(c, i)}</TableCell>
              <TableCell sx={{ whiteSpace: "nowrap" }}>
                <bdi dir="ltr">{c.model}</bdi>
              </TableCell>
              <TableCell align="right">{fmt.whole(c.tokensIn)}</TableCell>
              <TableCell align="right">{fmt.whole(c.tokensOut)}</TableCell>
              <TableCell align="right">{fmt.whole(c.tokensThinking)}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{c.stored ? "–" : fmt.time(c.ms)}</TableCell>
              <TableCell>{say.state(c)}</TableCell>
              <TableCell align="right" sx={onDesk}>{price(c, i)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow sx={{ "& td": { fontWeight: 600, color: "text.primary", fontSize: "0.875rem" } }}>
            <TableCell>{t("admin.demos.total")}</TableCell>
            <TableCell sx={onPhone}>{say.cost(run, fmt.usd3)}</TableCell>
            <TableCell />
            <TableCell align="right">{fmt.whole(sum("tokensIn"))}</TableCell>
            <TableCell align="right">{fmt.whole(sum("tokensOut"))}</TableCell>
            <TableCell align="right">{fmt.whole(sum("tokensThinking"))}</TableCell>
            <TableCell />
            <TableCell />
            <TableCell align="right" sx={onDesk} data-total>
              {say.cost(run, fmt.usd3)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
};

/** One takeoff of a demo visitor: first the page the visitor saw, then what only admins see: time, cost, visits, links and every AI call. */
const DashboardAdminDemoRun = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const say = useDemoText();
  const { runId = "" } = useParams();
  const { data: run, failed, retry } = useAdminData<DemoRunDetail>(END_POINTS.DASHBOARD.ADMIN.DEMOS.RUN(runId));

  if (failed)
    return (
      <>
        <AdminHead title={t("admin.demos.run")} />
        <Alert
          severity={failed === "gone" ? "info" : "error"}
          action={failed === "gone" ? <Button size="small" color="inherit" component={RouterLink} to={routes.dashboard.admin.demos.base}>{t("admin.demos.all")}</Button> : <Button size="small" color="inherit" onClick={retry}>{t("admin.retry")}</Button>}
        >
          {t(failed === "gone" ? "admin.demos.gone" : "admin.loadFailed")}
        </Alert>
      </>
    );
  if (!run)
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <CircularProgress aria-label={t("admin.demos.run")} />
      </Box>
    );
  const refused = Object.values(run.refused).reduce((n, x) => n + x, 0);
  return (
    <Box data-admin="demo-run">
      <AdminHead title={t("admin.demos.runOf", { date: fmt.moment(run.createdAt) })} subtitle={`${say.files(run)}${run.sheets ? `${fmt.comma}${t("admin.demos.sheets", { count: run.sheets })}` : ""}`} />
      {run.failed && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {t("admin.demos.failedHint")}
        </Alert>
      )}
      {run.kept ? (
        <KeptTakeoff runId={runId} />
      ) : (
        !run.failed && (
          <Alert severity="info" sx={{ mb: 3 }} data-not-kept>
            {t("admin.demos.notKept")}
          </Alert>
        )
      )}
      <Box sx={{ borderTop: 1, borderColor: "divider", mt: 4, pt: 3, mb: 2 }}>
        <Typography variant="h5" component="h2">
          {t("admin.demos.forAdmins")}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t("admin.demos.forAdminsHint")}
        </Typography>
      </Box>
      <Facts
        facts={[
          ...(run.kept
            ? []
            : [
                { label: t("admin.demos.steelFound"), value: say.found(run) },
                { label: t("admin.demos.concreteFound"), value: run.found ? say.concrete(run.found.concreteM3) : "–" },
              ]),
          { label: t("admin.demos.time"), value: fmt.time(run.ms) },
          { label: t("admin.demos.calls"), value: fmt.whole(run.calls), note: run.stored ? t("admin.demos.ofThemStored", { count: run.stored }) : undefined },
          { label: t("admin.demos.cost"), value: say.cost(run, fmt.usd3), note: run.limitUsd ? t("admin.demos.limit", { usd: fmt.usd(run.limitUsd) }) : undefined },
          { label: t("admin.demos.visitsThatDay"), value: run.visitsThatDay === null ? t("admin.demos.notNoted") : fmt.whole(run.visitsThatDay) },
          { label: t("admin.demos.linkViews"), value: say.views(run.links.reduce((n, l) => n + (l.views ?? 0), 0)) },
        ]}
      />
      {refused > 0 && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {t("admin.demos.refused", { count: refused })}
        </Alert>
      )}
      <Section title={t("admin.demos.links")}>
        {run.links.length ? (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t("admin.demos.name")}</TableCell>
                  <TableCell align="right">{t("admin.demos.views")}</TableCell>
                  <TableCell>{t("admin.demos.lastView")}</TableCell>
                  <TableCell>{t("admin.demos.until")}</TableCell>
                  <TableCell>{t("admin.demos.link")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {run.links.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell sx={{ fontWeight: 600, minWidth: 140 }}>
                      <bdi>{l.label || t("share.untitled")}</bdi>
                    </TableCell>
                    <TableCell align="right">{say.views(l.views)}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{fmt.moment(l.lastViewedAt)}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>{fmt.day(l.expiresAt)}</TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <LinkActions id={l.id} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <Typography color="textSecondary">{t("admin.demos.noLinkMade")}</Typography>
        )}
      </Section>
      <Section title={t("admin.demos.calls")} hint={run.list.length ? t("admin.demos.costNote") : undefined}>
        {run.list.length ? (
          <>
            <Calls run={run} />
            {run.list.some((c) => c.listed) && (
              <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
                * {t("admin.demos.listed")}
              </Typography>
            )}
          </>
        ) : (
          <Typography color="textSecondary">{t("admin.demos.noCalls")}</Typography>
        )}
      </Section>
    </Box>
  );
};

export default DashboardAdminDemoRun;
