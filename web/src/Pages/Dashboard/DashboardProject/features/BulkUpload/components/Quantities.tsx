import { Alert, Box, Button, CircularProgress, Link, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DownloadIcon from "@mui/icons-material/Download";
import HistoryIcon from "@mui/icons-material/History";
import SaveIcon from "@mui/icons-material/Save";
import LinkIcon from "@mui/icons-material/Link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isolate } from "src/shared/utils/isolate";
import { percentOf } from "src/shared/utils/percentOf";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { BoqItem } from "src/shared/types/boq";
import type { AggregatedBoqResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import { BoqPriceSummary, BoqTable } from "../../shared";
import { usePricedBoq } from "../../shared/usePricedBoq";
import DrawingExplorer, { type ShowLine } from "../drawings/DrawingExplorer";
import Corrections from "../PdfReviewStep/Corrections";
import { takeoffConfidence, takeoffFacts } from "../PdfReviewStep/reviewSummary";
import PartialLabel from "../PdfReviewStep/steel/PartialLabel";
import { claimKey } from "../PdfReviewStep/steel/steelText";
import { concreteState, countedKg, filesRead, notRead, notReadWhere, provisionalT, roughDigits, roughly, steelPartial } from "../resultFacts";
import { useBulkUploadContext } from "../store/Provider";
import ClientBoqCompare from "./ClientBoqCompare";
import ConcreteLabel from "./ConcreteLabel";
import DwgReviewPanel from "./DwgReviewPanel";
import Fold from "./Fold";
import HowMeasured from "./HowMeasured";
import NotCounted, { missingConcrete } from "./NotCounted";
import PerFileTable from "./PerFileTable";
import SteelGaps from "./SteelGaps";
import SteelByElement from "./SteelByElement";
import Tile from "./Tile";
import SampleNote from "./SampleNote";
import LinkDialog from "../share/LinkDialog";
import ShareDialog from "../share/ShareDialog";

type Part = "notCounted" | "check" | "how";

/** A drawing that may stand for several floors: the steel is for one of them. */
const oneOfSeveralFloors = (result: AggregatedBoqResult) =>
  result.fileResults.some((f) => {
    const floors = (f.qtoResult.metadata as QtoConfidenceMeta | undefined)?.ai_review?.multiplier;
    return !!floors && !floors.applied;
  });

const NO_ITEMS: BoqItem[] = [];

/**
 * The quantities: how much steel and concrete, the drawings they come from, the whole BOQ, and the files to
 * take away. Nothing here waits for an answer: what is assumed or missing is said, and the BOQ is ready.
 * Correcting a number is optional and folded below, like how everything was measured.
 */
const Quantities = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const whole = useNumberFormat(0);
  const { store, manager, connection } = useBulkUploadContext();
  const { pdfTakeoff } = store.state;
  const { save: canSave, keep, share, links, project, readOnly } = connection;
  const { steel } = result;

  const counted = result.mergedBoq?.items ?? NO_ITEMS;
  const { country } = store.state;
  const boq = usePricedBoq(connection.endpoints.PRICE_BOQ, counted, country);
  const { items, prices } = boq;
  /** to save or take along: with the prices on the page */
  const withPrices = (): AggregatedBoqResult => (prices ? { ...result, mergedBoq: { ...result.mergedBoq, items }, prices } : result);

  const [dialog, setDialog] = useState<"link" | "review" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // other totals than the saved ones (e.g. a number was corrected) can be saved again
  useEffect(() => setSaved(false), [result]);
  const onSave = async () => {
    setSaving(true);
    try {
      setSaved(await manager.save(withPrices()));
    } finally {
      setSaving(false);
    }
  };

  const oneFloor = oneOfSeveralFloors(result);
  const [shown, setShown] = useState<Partial<Record<Part, boolean>>>({});
  const toggle = (part: Part) => setShown((s) => ({ ...s, [part]: !s[part] }));
  const notCountedPlace = useRef<HTMLDivElement>(null);
  const seeNotCounted = () => {
    setShown((s) => ({ ...s, notCounted: true }));
    requestAnimationFrame(() => notCountedPlace.current?.scrollIntoView({ block: "start" }));
  };
  const [show, setShow] = useState<ShowLine | null>(null);
  const showLine = (id: string) => setShow((s) => ({ id, at: (s?.at ?? 0) + 1 }));

  const facts = useMemo(() => pdfTakeoff && takeoffFacts(pdfTakeoff), [pdfTakeoff]);
  const concrete = concreteState(result, pdfTakeoff, !!facts && takeoffConfidence(facts).level === "low");
  const steelT = result.totalSteel.weight_tonnes;
  const concreteM3 = result.totalConcrete.volume_m3;
  const notInTotal = items.filter((i) => i.allowance).length;
  const kg = countedKg(result);
  const answers = result.aiAnswers;

  const allowance = steel?.allowance;
  const allowanceKg = allowance?.kg ?? null;
  const rough = useNumberFormat(roughDigits((allowanceKg ?? 0) / 1000));
  const allowanceT = allowanceKg ? t("bulkUpload.quantities.about", { t: rough(roughly(allowanceKg / 1000)) }) : null;
  const assumedKg = steel?.assumed_kg ?? 0;
  const notCounted = assumedKg > 0 || !!allowance?.items.length || missingConcrete(result, facts).length > 0;
  const corrected = !!result.corrections?.length;
  const verifying = steel?.claim.unconfirmedRules.length ?? 0;
  const before = steel?.ai?.codeKg;
  const changedByLinks = before !== undefined && !result.corrections?.length && fmt(before / 1000) !== fmt(steel!.total_kg / 1000);

  const failed = result.fileResults.filter((f) => !f.qtoResult.success);
  const unread = notRead(result);
  const unreadPages = notReadWhere(result);
  const rateT = provisionalT(result);
  const read = filesRead(result);
  const steelStands = !!steelT && !steelPartial(result);
  // a Revit file without schedules: its bars are there, but not their sizes
  const modelBars = result.rebarSchedules?.total_kg ? 0 : (result.bim ?? []).reduce((n, m) => n + (m.modelBars ?? 0), 0);

  return (
    <Box data-quantities>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 2, mb: 2.5 }}>
        <Box sx={{ flex: "1 1 380px" }}>
          <Typography variant="h5" component="h2" sx={{ fontWeight: 600, letterSpacing: "-0.02em", fontSize: { xs: 24, sm: 28 } }}>
            {t("bulkUpload.quantities.title")}
          </Typography>
          <Typography color="textSecondary" sx={{ maxWidth: "70ch" }} data-claim>
            {t("bulkUpload.quantities.read", { count: read })}{" "}
            {steel && steelT > 0 && (verifying && steel.total_kg
              ? t("bulkUpload.quantities.preliminary", { percent: percentOf(steel.unconfirmed_kg, steel.total_kg), t: fmt(steel.unconfirmed_kg / 1000) })
              : t(`bulkUpload.steel.claim.${claimKey(steel)}`))}
          </Typography>
          {!!answers?.stored && (
            <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "70ch", mt: 0.75, display: "flex", gap: 0.75 }} data-stored-answers={answers.stored}>
              <HistoryIcon fontSize="small" aria-hidden />
              {answers.stored === answers.total ? t("bulkUpload.quantities.storedAll") : t("bulkUpload.quantities.storedSome", { ...answers })}
            </Typography>
          )}
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
          {items.length > 0 && (
            <>
              <ActionButton variant="contained" startIcon={<DownloadIcon />} onClick={() => manager.download("pdf")}>
                {t("bulkUpload.quantities.pdf")}
              </ActionButton>
              <ActionButton variant="contained" startIcon={<DownloadIcon />} onClick={() => manager.download("excel")}>
                {t("bulkUpload.quantities.excel")}
              </ActionButton>
            </>
          )}
          {items.length > 0 && links && (
            <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => setDialog("link")}>
              {t("share.visitor.button")}
            </Button>
          )}
          {items.length > 0 && canSave && (
            <Button
              variant="outlined"
              color={saved ? "success" : "primary"}
              onClick={onSave}
              disabled={saving || saved}
              startIcon={saving ? <CircularProgress size={18} color="inherit" /> : saved ? <CheckCircleIcon /> : <SaveIcon />}
            >
              {t(saving ? "bulkUpload.results.saving" : saved ? "bulkUpload.results.saved" : "bulkUpload.results.saveToProject")}
            </Button>
          )}
          {items.length > 0 && !canSave && keep && !result.sample && (
            <Button variant="outlined" onClick={() => keep.open(withPrices(), store.state.shown ? store.state.results[store.state.shown]?.job?.jobId : undefined)}>
              {keep.label}
            </Button>
          )}
          {!readOnly && <Button onClick={manager.startOver}>{t("bulkUpload.quantities.startOver")}</Button>}
        </Box>
      </Box>

      {dialog === "link" && links && <LinkDialog result={result} concrete={concrete} links={links} country={country} onClose={() => setDialog(null)} />}
      {dialog === "review" && share && <ShareDialog result={result} concrete={concrete} share={share} projectId={project?.id} country={country} onClose={() => setDialog(null)} />}

      {result.sample && connection.samples && <SampleNote id={result.sample} samples={connection.samples} />}
      {failed.map((f) => (
        <Alert key={f.fileName} severity="error" sx={{ mb: 2 }}>
          <bdi>{f.fileName}</bdi>: {t("bulkUpload.review.failed")}
          {f.qtoResult.error && (
            <Typography variant="caption" component="div" color="textSecondary">
              <bdi>{f.qtoResult.error}</bdi>
            </Typography>
          )}
        </Alert>
      ))}
      {result.hybridError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("bulkUpload.hybrid.failed")}
        </Alert>
      )}
      {result.scheduleError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <bdi>{result.scheduleError}</bdi>
        </Alert>
      )}
      {modelBars > 0 && (
        <Alert severity="info" sx={{ mb: 2 }} data-model-bars={modelBars}>
          {t("bulkUpload.bim.modelBars", { n: whole(modelBars) })}
        </Alert>
      )}
      {unread > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} data-not-read={unread}>
          {t("bulkUpload.quantities.notRead", { count: unread })}{" "}
          {unreadPages && t("bulkUpload.quantities.notReadPages", { pages: isolate(unreadPages) })}
        </Alert>
      )}
      {rateT > steelT && (
        <Alert severity="warning" sx={{ mb: 2 }} data-provisional={rateT}>
          {t(steelT ? "bulkUpload.quantities.provisionalWarning" : "bulkUpload.quantities.provisionalOnly", { counted: fmt(steelT), t: fmt(rateT) })}
        </Alert>
      )}
      {oneFloor && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t("bulkUpload.quantities.floors")}
        </Alert>
      )}

      {!items.length ? (
        <>
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t("bulkUpload.quantities.nothing")}
          </Alert>
          {result.fileResults.length > 0 && <PerFileTable result={result} />}
        </>
      ) : (
        <>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 5fr) minmax(0, 4fr)" }, gap: 2, mb: 2 }}>
            <Tile strong label={t("bulkUpload.review.steel")} value={steelT} unit={steelT ? t("bulkUpload.quantities.tonnesCounted") : ""}>
              {!steelT && (
                <Typography variant="body2" color="textSecondary">
                  {t("bulkUpload.quantities.noSteel")}
                </Typography>
              )}
              {kg !== null && (
                <Typography color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }} data-counted-kg={kg}>
                  {t("bulkUpload.steel.kg", { v: fmt(kg) })}
                </Typography>
              )}
              <PartialLabel steel={steel} missing={steelPartial(result)} />
              <SteelGaps result={result} />
              {!steel?.partial && !!result.rebarSchedules?.total_kg && (
                <Typography variant="body2" color="textSecondary">
                  {t("bulkUpload.steelResults.fromSchedules")}
                </Typography>
              )}
              {assumedKg > 0 && (
                <Typography data-assumed={assumedKg}>
                  <b>{t("bulkUpload.quantities.plusAssumed", { t: fmt(assumedKg / 1000) })}</b>{" "}
                  <Typography component="span" color="textSecondary">
                    {t("bulkUpload.quantities.assumedFor")}
                  </Typography>
                </Typography>
              )}
              {allowanceT && (
                <Typography data-allowance={allowanceKg}>
                  <b>{t("bulkUpload.quantities.plus", { about: allowanceT })}</b>{" "}
                  <Typography component="span" color="textSecondary">
                    {t("bulkUpload.quantities.allowanceFor")}
                  </Typography>
                </Typography>
              )}
              {(assumedKg > 0 || !!allowance?.items.length) && <SeeNotCounted onClick={seeNotCounted} />}
              {changedByLinks && (
                <Typography variant="body2" color="textSecondary">
                  {t("bulkUpload.quantities.changedByLinks", { before: fmt(before / 1000) })}
                </Typography>
              )}
            </Tile>
            <Tile label={t("bulkUpload.review.concrete")} value={concreteM3} unit={concreteM3 ? "m³" : ""}>
              <ConcreteLabel />
              {missingConcrete(result, facts).length > 0 && <SeeNotCounted onClick={seeNotCounted} />}
              {concreteM3 > 0 && (
                <Typography variant="body2" color="textSecondary">
                  {t("bulkUpload.steelResults.concreteHint")}
                </Typography>
              )}
              {/* a check of two complete figures; with one of them incomplete it would mislead */}
              {steelStands && concreteM3 > 0 && !concrete && (
                <Typography variant="body2" color="textSecondary" data-ratio>
                  {t("bulkUpload.quantities.ratio", { kg: Math.round((steelT * 1000) / concreteM3) })}
                </Typography>
              )}
            </Tile>
          </Box>

          <DrawingExplorer show={show} />

          <Box component="section" sx={{ mb: 3 }} data-boq={items.length}>
            <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
              {t("bulkUpload.quantities.boq", { count: items.length })}
            </Typography>
            {notInTotal > 0 && (
              <Typography variant="body2" color="textSecondary">
                {t("bulkUpload.quantities.boqHint", { count: notInTotal })}
              </Typography>
            )}
            <Box sx={{ mt: 1.5 }}>
              <BoqPriceSummary {...boq} country={country} onCountry={store.setCountry} />
              <BoqTable items={items} currency={prices?.currency} />
            </Box>
          </Box>

          <SteelByElement result={result} allowanceT={allowanceT} />

          {(notCounted || !!steel) && (
            <div ref={notCountedPlace} style={{ scrollMarginTop: 88 }}>
              <Fold title={t("bulkUpload.notCounted.title")} hint={t("bulkUpload.notCounted.hint")} open={!!shown.notCounted} onToggle={() => toggle("notCounted")}>
                <NotCounted result={result} facts={facts} onShow={showLine} />
              </Fold>
            </div>
          )}

          <Fold title={t("bulkUpload.quantities.how")} hint={steel ? t("bulkUpload.quantities.howHint") : undefined} open={!!shown.how} onToggle={() => toggle("how")}>
            <HowMeasured result={result} />
          </Fold>

          {readOnly ? null : pdfTakeoff ? (
            <Fold title={t(corrected ? "bulkUpload.corrections.titleCount" : "bulkUpload.corrections.title", { count: result.corrections?.length ?? 0 })} hint={t("bulkUpload.corrections.hint")} open={!!shown.check} onToggle={() => toggle("check")}>
              <Corrections />
            </Fold>
          ) : (
            <DwgCheck result={result} open={!!shown.check} onToggle={() => toggle("check")} />
          )}

          {!readOnly && <ClientBoqCompare result={result} />}

          {share && (
            <Typography variant="body2" color="textSecondary" sx={{ mt: 3 }} data-review>
              {t("share.review.hint")}{" "}
              <Link component="button" type="button" onClick={() => setDialog("review")} sx={{ fontWeight: 600, verticalAlign: "baseline" }}>
                {t("share.review.button")}
              </Link>
            </Typography>
          )}
        </>
      )}
    </Box>
  );
};

const SeeNotCounted = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation("dashboard");
  return (
    <Link component="button" type="button" onClick={onClick} sx={{ fontSize: 14, fontWeight: 600, textAlign: "start" }}>
      {t("bulkUpload.quantities.seeNotCounted")}
    </Link>
  );
};

/** DWG and DXF: the points the checks raised. Only a typical-floor multiplier can change a number, when applied. */
const DwgCheck = ({ result, open, onToggle }: { result: AggregatedBoqResult; open: boolean; onToggle: () => void }) => {
  const { t } = useTranslation("dashboard");
  const { store } = useBulkUploadContext();
  const any = result.fileResults.some((f) => {
    const meta = f.qtoResult.metadata as QtoConfidenceMeta | undefined;
    return f.qtoResult.success && (meta?.qs_checks?.length || meta?.ai_review || meta?.ai_review_error);
  });
  if (!any) return null;
  return (
    <Fold title={t("bulkUpload.quantities.checks")} hint={t("bulkUpload.quantities.checksHint")} open={open} onToggle={onToggle}>
      <DwgReviewPanel result={result} onResultChange={store.setAggregatedResult} />
    </Fold>
  );
};

export default Quantities;
