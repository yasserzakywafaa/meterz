import { Alert, Box, Button, Divider, Paper, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import PdfReviewSummary from "./PdfReviewSummary";
import ReviewNeeds from "./ReviewNeeds";
import CorrectionRecord from "./steel/CorrectionRecord";
import DecisionView from "./steel/DecisionView";
import SteelStepNav from "./steel/SteelStepNav";
import SteelStepView from "./steel/SteelStepView";
import SteelTotal from "./steel/SteelTotal";
import { REVIEW_VIEWS, STEEL_STEPS, type ReviewView, type SteelStep } from "./steel/steelSteps";

/**
 * Check the takeoff of PDF drawings. It opens on the decisions: the total, what is still open and what a
 * person has to decide, the largest weight first. Behind them are the five steps (mesh, additional bars,
 * beams, columns and footings, total), each with the numbered drawing beside its table. Drawings without
 * steel have one page: what needs an answer, the totals and the comparison with another total.
 */
const PdfReviewStep = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const [view, setView] = useState<ReviewView>("decisions");
  /** Lines to show when a step is opened from a decision. */
  const [focus, setFocus] = useState<string[]>([]);
  const { pdfTakeoff, isProcessing, aggregatedResult } = store.state;
  if (!pdfTakeoff) return null;

  const steel = aggregatedResult?.steel;
  const corrections = aggregatedResult?.corrections ?? [];
  const at = REVIEW_VIEWS.indexOf(view);
  const last = !steel || view === "total";
  const go = (next: ReviewView, ids: string[] = []) => {
    setFocus(ids);
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const failed = aggregatedResult?.fileResults.filter((f) => !f.qtoResult.success) ?? [];
  // Feet-inches when every measured view of the file uses an imperial scale.
  const unitSystemOf = (pageScales: { system?: string | null; mmPerPt: number | null }[]) => {
    const measured = pageScales.filter((s) => s.mmPerPt);
    return measured.length > 0 && measured.every((s) => s.system === "imperial") ? "imperial" : "metric";
  };
  const setUnits = pdfTakeoff.files.every((f) => unitSystemOf(f.pageScales) === "imperial") ? "imperial" : "metric";

  return (
    <Box>
      <Box sx={{ mb: 2.5 }}>
        <Typography component="h2" sx={{ fontWeight: 600, letterSpacing: "-0.01em" }} variant="h5">
          {t("bulkUpload.review.title")}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ maxWidth: 680, mt: 0.5 }}>
          {t(steel ? "bulkUpload.review.introSteel" : "bulkUpload.review.intro")}
        </Typography>
      </Box>

      {failed.map((f) => (
        <Alert key={f.fileName} severity="error" sx={{ mb: 2 }}>
          {f.fileName}: {f.qtoResult.error || t("bulkUpload.review.failed")}
        </Alert>
      ))}

      {steel && <SteelStepNav steel={steel} active={view} onChange={go} />}
      {steel && view === "decisions" && (
        <DecisionView steel={steel} concreteM3={aggregatedResult?.totalConcrete.volume_m3 ?? 0} onOpen={go}>
          <ReviewNeeds unitSystem={setUnits} belowSteel />
        </DecisionView>
      )}
      {steel && STEEL_STEPS.includes(view as SteelStep) && <SteelStepView key={`${view}|${focus.join()}`} steel={steel} step={view as SteelStep} focus={focus} />}
      {last && (
        <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2.5 }}>
          {steel && <SteelTotal steel={steel} />}
          {!steel && (
            <Paper variant="outlined" sx={{ p: 3 }}>
              <ReviewNeeds unitSystem={setUnits} />
            </Paper>
          )}
          <PdfReviewSummary unitSystem={setUnits} />
          <CorrectionRecord corrections={corrections} />
          <Typography variant="body2" color="textSecondary">
            {t("bulkUpload.review.nextPrices")}
          </Typography>
        </Box>
      )}

      <Divider sx={{ my: 3 }} />

      <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 2 }}>
        <Button variant="outlined" onClick={() => (steel && at > 0 ? go(REVIEW_VIEWS[at - 1]) : store.setCurrentStep("stage"))} disabled={isProcessing}>
          {t("bulkUpload.review.back")}
        </Button>
        {last ? (
          <Button variant="contained" onClick={manager.confirmPdfReview} disabled={isProcessing}>
            {t(steel?.partial ? "bulkUpload.review.seePartial" : "bulkUpload.cadReview.next")}
          </Button>
        ) : (
          <Button variant="contained" onClick={() => go(REVIEW_VIEWS[at + 1])}>
            {t("bulkUpload.review.next", { step: t(`bulkUpload.steel.step.${REVIEW_VIEWS[at + 1]}`) })}
          </Button>
        )}
      </Box>
    </Box>
  );
};

export default PdfReviewStep;
