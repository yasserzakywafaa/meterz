import { Alert, Box, Button, CircularProgress, Divider, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBulkUploadContext } from "../store/Provider";
import PdfReviewSummary from "./PdfReviewSummary";
import SteelStepNav from "./steel/SteelStepNav";
import SteelStepView from "./steel/SteelStepView";
import SteelTotal from "./steel/SteelTotal";
import { STEEL_STEPS } from "./steel/steelSteps";

/**
 * Check the takeoff of PDF drawings. Steel read from the sheets is checked in five steps (mesh,
 * additional bars, beams, columns and footings, total), each with the numbered drawing beside its
 * table. Then the totals, what needs an answer and the comparison with the engineer's figure.
 */
const PdfReviewStep = () => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const [step, setStep] = useState(0);
  const { pdfTakeoff, pdfDirty, isProcessing, aggregatedResult } = store.state;
  if (!pdfTakeoff) return null;

  const steel = aggregatedResult?.steel;
  const last = !steel || step === STEEL_STEPS.length;
  const go = (next: number) => {
    setStep(next);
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
      <Box sx={{ mb: 3, p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", }}>
        <Typography sx={{ fontWeight: 600, letterSpacing: "-0.01em" }} variant="h5">
          {t("bulkUpload.review.title")}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ maxWidth: 680, mt: 0.5 }}>
          {t(steel ? "bulkUpload.review.introSteel" : "bulkUpload.review.intro")}
        </Typography>
        {pdfDirty && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {t("bulkUpload.review.dirty")}
          </Alert>
        )}
      </Box>

      {failed.map((f) => (
        <Alert key={f.fileName} severity="error" sx={{ mb: 2 }}>
          {f.fileName}: {f.qtoResult.error || t("bulkUpload.review.failed")}
        </Alert>
      ))}

      {steel && <SteelStepNav steel={steel} active={step} onChange={setStep} />}
      {steel && !last && <SteelStepView key={step} steel={steel} step={STEEL_STEPS[step]} />}
      {steel && last && (
        <Box sx={{ mb: 2.5 }}>
          <SteelTotal steel={steel} />
        </Box>
      )}
      {last && <PdfReviewSummary unitSystem={setUnits} />}

      <Divider sx={{ my: 3 }} />

      <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 2 }}>
        <Button
          variant="outlined"
          onClick={() => (steel && step > 0 ? go(step - 1) : store.setCurrentStep("stage"))}
          disabled={isProcessing}
        >
          {t("bulkUpload.review.back")}
        </Button>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          <Button
            variant="outlined"
            onClick={() => manager.recomputePdfTakeoff()}
            disabled={isProcessing || !pdfDirty}
            startIcon={isProcessing ? <CircularProgress size={16} /> : undefined}
          >
            {t("bulkUpload.review.recalculate")}
          </Button>
          {last ? (
            <Button variant="contained" onClick={manager.confirmPdfReview} disabled={isProcessing}>
              {t("bulkUpload.review.confirm")}
            </Button>
          ) : (
            <Button variant="contained" onClick={() => go(step + 1)}>
              {t("bulkUpload.review.next", { step: t(`bulkUpload.steel.step.${[...STEEL_STEPS, "total" as const][step + 1]}`) })}
            </Button>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default PdfReviewStep;
