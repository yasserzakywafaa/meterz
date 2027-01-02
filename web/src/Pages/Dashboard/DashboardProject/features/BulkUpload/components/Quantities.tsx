import { Alert, Box, Button, CircularProgress, Link, Paper, Typography } from "@mui/material";
import { ActionButton, AnimatedNumber } from "@yasserzakywafaa/client-core/web/motion";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DownloadIcon from "@mui/icons-material/Download";
import HistoryIcon from "@mui/icons-material/History";
import SaveIcon from "@mui/icons-material/Save";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isolate } from "src/shared/utils/isolate";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { AggregatedBoqResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import { BoqTable } from "../../shared";
import CheckNumbers, { type OpenAt } from "../PdfReviewStep/CheckNumbers";
import { needsInput, takeoffConfidence, takeoffFacts } from "../PdfReviewStep/reviewSummary";
import PartialLabel from "../PdfReviewStep/steel/PartialLabel";
import { claimKey } from "../PdfReviewStep/steel/steelText";
import { concreteState, countedKg, filesRead, notRead, notReadWhere, provisionalT, roughDigits, roughly, steelPartial } from "../resultFacts";
import { useBulkUploadContext } from "../store/Provider";
import AllowanceList from "./AllowanceList";
import AssumedList from "./AssumedList";
import ClientBoqCompare from "./ClientBoqCompare";
import ConcreteLabel from "./ConcreteLabel";
import DwgReviewPanel from "./DwgReviewPanel";
import Fold from "./Fold";
import HowMeasured from "./HowMeasured";
import PerFileTable from "./PerFileTable";
import SteelGaps from "./SteelGaps";
import SteelByElement from "./SteelByElement";

type Part = "allowance" | "boq" | "check" | "how";

const Tile = ({ label, value, digits = 2, unit, strong, children }: { label: string; value: number | null; digits?: number; unit: string; strong?: boolean; children?: ReactNode }) => {
  const fmt = useNumberFormat(digits);
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, borderColor: strong ? "primary.main" : "divider" }}>
      <Typography variant="body2" color="textSecondary">
        {label}
      </Typography>
      <Typography component="p" sx={{ fontSize: { xs: 36, sm: 44 }, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, fontVariantNumeric: "tabular-nums" }}>
        {value ? <AnimatedNumber value={value} format={fmt} animateOnMount /> : "–"}{" "}
        <Typography component="span" sx={{ fontSize: 19, fontWeight: 500, color: "text.secondary", letterSpacing: 0 }}>
          {unit}
        </Typography>
      </Typography>
      <Box sx={{ mt: 0.75, display: "grid", gap: 1, justifyItems: "start" }}>{children}</Box>
    </Paper>
  );
};

/** A drawing that stands for several floors: the steel is for one of them until somebody says so. */
const waitsForFloors = (result: AggregatedBoqResult) =>
  result.fileResults.some((f) => {
    const floors = (f.qtoResult.metadata as QtoConfidenceMeta | undefined)?.ai_review?.multiplier;
    return !!floors && !floors.applied;
  });

/**
 * The quantities: how much steel and concrete, what is not in the figures, where it goes, and the files to
 * take away. Checking or changing a number is optional and folded below, like how everything was measured.
 */
const Quantities = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const whole = useNumberFormat(0);
  const { store, manager, connection } = useBulkUploadContext();
  const { pdfTakeoff } = store.state;
  const { save: canSave, keep } = connection;
  const { steel } = result;

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // other totals than the saved ones (e.g. a number was corrected) can be saved again
  useEffect(() => setSaved(false), [result]);
  const onSave = async () => {
    setSaving(true);
    try {
      setSaved(await manager.save());
    } finally {
      setSaving(false);
    }
  };

  const floorsOpen = waitsForFloors(result);
  const [shown, setShown] = useState<Partial<Record<Part, boolean>>>({ check: floorsOpen });
  const [at, setAt] = useState<OpenAt | null>(null);
  const toggle = (part: Part) => setShown((s) => ({ ...s, [part]: !s[part] }));
  const places = useRef<Partial<Record<Part, HTMLDivElement | null>>>({});
  const place = (part: Part) => (el: HTMLDivElement | null) => void (places.current[part] = el);
  /** Opens a part that is further down and brings it into view. */
  const goTo = (part: Part, openAt: OpenAt | null = null) => {
    setAt(openAt);
    setShown((s) => ({ ...s, [part]: true }));
    // a row of the steel tables brings itself into view
    if (!openAt) requestAnimationFrame(() => places.current[part]?.scrollIntoView({ block: part === "allowance" ? "nearest" : "start" }));
  };

  const facts = useMemo(() => pdfTakeoff && takeoffFacts(pdfTakeoff), [pdfTakeoff]);
  const concrete = concreteState(result, pdfTakeoff, !!facts && takeoffConfidence(facts).level === "low");
  const steelT = result.totalSteel.weight_tonnes;
  const concreteM3 = result.totalConcrete.volume_m3;
  const items = result.mergedBoq?.items ?? [];
  const notInTotal = items.filter((i) => i.allowance).length;
  const kg = countedKg(result);
  const answers = result.aiAnswers;

  const allowance = steel?.allowance;
  const allowanceKg = allowance?.kg ?? null;
  const rough = useNumberFormat(roughDigits((allowanceKg ?? 0) / 1000));
  const allowanceT = allowanceKg ? t("bulkUpload.quantities.about", { t: rough(roughly(allowanceKg / 1000)) }) : null;
  const assumedKg = steel?.assumed_kg ?? 0;
  const notCounted = assumedKg > 0 || !!allowance?.items.length;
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
              ? t("bulkUpload.quantities.preliminary", { count: verifying, percent: Math.round((100 * steel.unconfirmed_kg) / steel.total_kg), t: fmt(steel.unconfirmed_kg / 1000) })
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
            <ActionButton variant="contained" startIcon={<DownloadIcon />} onClick={manager.downloadWorkbook}>
              {t("bulkUpload.quantities.excel")}
            </ActionButton>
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
          {items.length > 0 && !canSave && keep && (
            <Button variant="outlined" onClick={() => keep.open(result)}>
              {keep.label}
            </Button>
          )}
          <Button onClick={manager.startOver}>{t("bulkUpload.quantities.startOver")}</Button>
        </Box>
      </Box>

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
      {floorsOpen && (
        <Alert severity="warning" sx={{ mb: 2 }}>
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
              {notCounted && (
                <Link component="button" type="button" onClick={() => (shown.allowance ? toggle("allowance") : goTo("allowance"))} aria-expanded={!!shown.allowance} sx={{ fontSize: 14, fontWeight: 600, textAlign: "start" }}>
                  {t(shown.allowance ? "bulkUpload.quantities.hideNotCounted" : "bulkUpload.quantities.seeNotCounted")}
                </Link>
              )}
              {changedByLinks && (
                <Typography variant="body2" color="textSecondary">
                  {t("bulkUpload.quantities.changedByLinks", { before: fmt(before / 1000) })}
                </Typography>
              )}
            </Tile>
            <Tile label={t("bulkUpload.review.concrete")} value={concreteM3} unit={concreteM3 ? "m³" : ""}>
              <ConcreteLabel />
              {facts && needsInput(facts) ? (
                <Link component="button" type="button" onClick={() => goTo("check")} sx={{ fontSize: 14, fontWeight: 600, textAlign: "start" }}>
                  {t("bulkUpload.quantities.fillIn")}
                </Link>
              ) : (
                concrete?.partial && (
                  <Link component="button" type="button" onClick={() => goTo("how")} sx={{ fontSize: 14, fontWeight: 600, textAlign: "start" }}>
                    {t("bulkUpload.quantities.seeMissing")}
                  </Link>
                )
              )}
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

          {shown.allowance && notCounted && (
            <div ref={place("allowance")} style={{ scrollMarginTop: 88 }}>
              {assumedKg > 0 && <AssumedList steel={steel!} onOpen={(step, ids) => goTo("check", { step, ids })} />}
              {!!allowance?.items.length && <AllowanceList steel={steel!} onFillIn={(step, ids) => goTo("check", { step, ids })} />}
            </div>
          )}

          <SteelByElement result={result} allowanceT={allowanceT} />

          <Fold title={t("bulkUpload.quantities.boq", { count: items.length })} hint={notInTotal ? t("bulkUpload.quantities.boqHint", { count: notInTotal }) : undefined} open={!!shown.boq} onToggle={() => toggle("boq")}>
            <BoqTable items={items} showRateAmount={false} />
          </Fold>

          <div ref={place("check")} style={{ scrollMarginTop: 88 }}>
            {pdfTakeoff ? (
              <Fold title={t("bulkUpload.quantities.check")} hint={t(steel ? "bulkUpload.quantities.checkHint" : "bulkUpload.quantities.checkConcreteHint")} open={!!shown.check} onToggle={() => toggle("check")}>
                <CheckNumbers key={at?.ids.join()} at={at} />
              </Fold>
            ) : (
              <DwgCheck result={result} open={!!shown.check} onToggle={() => toggle("check")} />
            )}
          </div>

          <div ref={place("how")} style={{ scrollMarginTop: 88 }}>
            <Fold title={t("bulkUpload.quantities.how")} hint={steel ? t("bulkUpload.quantities.howHint") : undefined} open={!!shown.how} onToggle={() => toggle("how")}>
              <HowMeasured result={result} />
            </Fold>
          </div>

          <ClientBoqCompare result={result} />
        </>
      )}
    </Box>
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
    <Fold title={t("bulkUpload.quantities.check")} hint={t("bulkUpload.quantities.checkCadHint")} open={open} onToggle={onToggle}>
      <DwgReviewPanel result={result} onResultChange={store.setAggregatedResult} />
    </Fold>
  );
};

export default Quantities;
