import { Alert, Box, Button, Paper, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams } from "react-router-dom";

import { routes } from "src/application/routes";
import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import Page from "src/components/shared/Page/Page";
import { ConcreteChip } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/ConcreteLabel";
import Fold from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/Fold";
import SteelByElement from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/SteelByElement";
import Tile from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/Tile";
import PartialLabel from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/PdfReviewStep/steel/PartialLabel";
import { reasonText } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/PdfReviewStep/steel/steelText";
import { type ConcreteState, countedKg, roughDigits, roughly } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/resultFacts";
import { BoqPriceSummary, BoqTable } from "src/Pages/Dashboard/DashboardProject/features/shared";
import { readLinks } from "src/Pages/Demo/keptLinks";
import { useCountOnce } from "src/shared/hooks/useCountOnce";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { percentOf } from "src/shared/utils/percentOf";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { saveFile } from "src/shared/utils/saveFile";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { ShareView } from "src/shared/types/share";
import AnswerForm from "./AnswerForm";
import Answers from "./Answers";
import SharedRules from "./SharedRules";
import { type SendAnswer, useShare } from "./useShare";

/** The shared numbers in the form of a result, so that the parts of the quantities page show them: what they read, and no more. */
const asResult = ({ steelT, concreteM3, items, by_dia, steel, partial }: ShareView["result"]) =>
  ({
    totalSteel: { weight_tonnes: steelT, length_m: 0 },
    totalConcrete: { volume_m3: concreteM3, weight_tonnes: 0, area_m2: 0 },
    mergedBoq: { items: items.map((i) => ({ ...i, notes: "" })) },
    steel: steel && { ...steel, by_dia, partial },
    steelGaps: !steel && partial ? [{ group: "", floors: [] }] : [],
    ...(steel ? {} : { rebarSchedules: { by_dia, total_kg: Object.values(by_dia).reduce((a, kg) => a + kg, 0), lines: [], schedules: [], checks: [] } }),
  }) as unknown as AggregatedBoqResult;

const NAME_KEY = "meterz-reader-name";
const savedName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

const Takeoff = ({ id, view, send }: { id: string; view: ShareView; send: SendAnswer }) => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();
  const fmt = useNumberFormat();
  const { steel, concrete, files, items, partial, steelT, concreteM3 } = view.result;
  const result = useMemo(() => asResult(view.result), [view.result]);
  const rough = useNumberFormat(roughDigits((steel?.allowance_kg ?? 0) / 1000));
  const allowanceT = steel?.allowance_kg ? t("bulkUpload.quantities.about", { t: rough(roughly(steel.allowance_kg / 1000)) }) : null;
  const kg = countedKg(result);
  // the BOQ is what a reader came for, except an engineer who is asked about the rules
  const [boq, setBoq] = useState(!view.rules);
  const [name, setName] = useState(savedName);
  const keepName = (v: string) => {
    setName(v);
    try {
      localStorage.setItem(NAME_KEY, v);
    } catch {
      // asked again next time
    }
  };
  const download = async (file: "pdf" | "excel") => {
    try {
      const { data } = await axios.get<Blob>(file === "pdf" ? END_POINTS.SHARE.PDF(id) : END_POINTS.SHARE.EXCEL(id), { responseType: "blob" });
      saveFile(data, file === "pdf" ? "meterz-quantities.pdf" : "meterz-quantities.xlsx");
    } catch (error) {
      Notify({ content: t("bulkUpload.quantities.fileFailed"), type: ToastTypes.Error });
      throw error;
    }
  };
  const comments = view.answers.filter((a) => a.rule === null);

  return (
    <Box data-shared-takeoff>
      <Typography variant="h1" sx={{ fontSize: { xs: "1.75rem", sm: "2.25rem" }, overflowWrap: "anywhere" }}>
        <bdi>{view.label || t(view.demo ? "share.visitor.label" : "share.untitled")}</bdi>
      </Typography>
      <Typography color="textSecondary" sx={{ maxWidth: "70ch", mt: 1 }}>
        {t("share.asOf", { date: when(view.createdAt) })} {t("share.untilSentence", { date: when(view.expiresAt) })}
      </Typography>
      {files.length > 0 && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1, overflowWrap: "anywhere" }} data-shared-files>
          {t("share.files")}{" "}
          {files.map((f, i) => (
            <span key={f}>
              {i > 0 && ", "}
              <bdi>{f}</bdi>
            </span>
          ))}
        </Typography>
      )}

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 2.5 }}>
        {(["pdf", "excel"] as const).map((file) => (
          <ActionButton key={file} variant="contained" startIcon={<DownloadIcon />} onClick={() => download(file)}>
            {t(`bulkUpload.quantities.${file}`)}
          </ActionButton>
        ))}
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 5fr) minmax(0, 4fr)" }, gap: 2, my: 3 }}>
        <Tile strong label={t("bulkUpload.review.steel")} value={steelT} unit={steelT ? t("bulkUpload.quantities.tonnesCounted") : ""}>
          {kg !== null && (
            <Typography color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }} data-counted-kg={kg}>
              {t("bulkUpload.steel.kg", { v: fmt(kg) })}
            </Typography>
          )}
          <PartialLabel steel={result.steel} missing={partial} />
          {!!steel?.unconfirmed_kg && (
            <Typography variant="body2">{t("share.preliminary", { percent: percentOf(steel.unconfirmed_kg, steel.total_kg), t: fmt(steel.unconfirmed_kg / 1000) })}</Typography>
          )}
          {!!steel?.assumed_kg && (
            <Typography data-assumed={steel.assumed_kg}>
              <b>{t("bulkUpload.quantities.plusAssumed", { t: fmt(steel.assumed_kg / 1000) })}</b>{" "}
              <Typography component="span" color="textSecondary">
                {t("bulkUpload.quantities.assumedFor")}
              </Typography>
            </Typography>
          )}
          {allowanceT && (
            <Typography data-allowance={steel!.allowance_kg}>
              <b>{t("bulkUpload.quantities.plus", { about: allowanceT })}</b>{" "}
              <Typography component="span" color="textSecondary">
                {t("bulkUpload.quantities.allowanceFor")}
              </Typography>
            </Typography>
          )}
        </Tile>
        <Tile label={t("bulkUpload.review.concrete")} value={concreteM3} unit={concreteM3 ? "m³" : ""}>
          <ConcreteChip state={concrete as ConcreteState | null} volume={concreteM3} />
        </Tile>
      </Box>

      <SteelByElement result={result} allowanceT={allowanceT} />

      {!!steel?.open.length && (
        <Paper variant="outlined" component="section" sx={{ p: { xs: 2, sm: 3 }, mb: 2 }} data-shared-open={steel.open.length}>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
            {t("share.openTitle")}
          </Typography>
          <Table size="small" sx={{ "& td": { px: { xs: 0.75, sm: 1 }, textAlign: "start", verticalAlign: "top" } }}>
            <TableBody>
              {steel.open.map((o, i) => (
                <TableRow key={i}>
                  <TableCell sx={{ width: "42%", fontWeight: 600 }}>
                    {o.reason === "sections"
                      ? t("share.sections")
                      : `${t(`bulkUpload.steel.element.${o.element}` as never)}: ${t(`bulkUpload.steel.role.${o.what.replace(" ", "_")}` as never)} × ${o.count}`}
                  </TableCell>
                  <TableCell sx={{ color: "text.secondary" }}>{o.reason === "sections" ? t("share.sectionsText") : reasonText(o.reason, t)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      <Fold title={t("bulkUpload.quantities.boq", { count: items.length })} open={boq} onToggle={() => setBoq(!boq)}>
        {view.result.prices && <BoqPriceSummary items={result.mergedBoq.items} prices={view.result.prices} />}
        <BoqTable items={result.mergedBoq.items} currency={view.result.prices?.currency} />
      </Fold>

      {view.open && (
        <Alert severity="info" sx={{ my: 3 }}>
          {t("share.answersStay")}
        </Alert>
      )}
      {view.rules && <SharedRules view={{ ...view, rules: view.rules }} name={name} onName={keepName} send={send} />}

      {(view.open || comments.length > 0) && (
        <Paper variant="outlined" component="section" sx={{ p: { xs: 2, sm: 3 } }} data-shared-comments={comments.length}>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
            {t("share.comments")}
          </Typography>
          <Answers answers={comments} />
          {view.open && <AnswerForm rule={null} name={name} onName={keepName} send={send} />}
        </Paper>
      )}

      {view.demo && (
        <Box component="section" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2, borderTop: 1, borderColor: "divider", mt: 4, pt: 3 }}>
          <Typography color="textSecondary" sx={{ maxWidth: "60ch" }}>
            {t("share.visitor.ctaText")}
          </Typography>
          <Button component={RouterLink} to={routes.demo} variant="outlined">
            {t("share.visitor.cta")}
          </Button>
        </Box>
      )}
    </Box>
  );
};

/** A takeoff someone shared by link: read-only numbers and, where the link allows it, answers and comments. No login. */
const SharedTakeoffPage = () => {
  const { t } = useTranslation("dashboard");
  const id = useParams().shareId ?? "";
  const { view, problem, retry, send } = useShare(id);
  // the links of the demo only, and not by the visitor who made it
  useCountOnce(END_POINTS.SHARE.VIEWS(id), !!view?.demo && !readLinks().some((l) => l.id === id));
  return (
    <Page title={t("share.pageTitle")} noIndex isLoading={!view && !problem}>
      {problem ? (
        <Box data-share-problem={problem}>
          <Typography variant="h1" sx={{ fontSize: { xs: "1.75rem", sm: "2.25rem" }, mb: 1.5 }}>
            {t(problem === "gone" ? "share.gone" : "share.loadFailed")}
          </Typography>
          <Typography color="textSecondary" sx={{ mb: 3, maxWidth: "60ch" }}>
            {t(problem === "gone" ? "share.goneText" : "share.loadFailedText")}
          </Typography>
          {problem === "gone" ? (
            <Button component={RouterLink} to={routes.root} variant="contained">
              {t("share.home")}
            </Button>
          ) : (
            <Button variant="contained" onClick={retry}>
              {t("share.retry")}
            </Button>
          )}
        </Box>
      ) : (
        view && <Takeoff id={id} view={view} send={send} />
      )}
    </Page>
  );
};

export default SharedTakeoffPage;
