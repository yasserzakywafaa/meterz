import { Alert, Box, Button, CircularProgress, Divider, Typography } from "@mui/material";
import { useBulkUploadContext } from "../store/Provider";
import PdfReviewSummary from "./PdfReviewSummary";

/**
 * Check the AI takeoff of PDF drawings: totals, what needs an answer, one-click fixes and the
 * comparison with the engineer's figure. Quantities are measured from the PDF geometry, not
 * estimated by the AI.
 */
const PdfReviewStep = () => {
  const { store, manager } = useBulkUploadContext();
  const { pdfTakeoff, pdfDirty, isProcessing, aggregatedResult } = store.state;
  if (!pdfTakeoff) return null;

  const failed = aggregatedResult?.fileResults.filter((f) => !f.qtoResult.success) ?? [];
  // Feet-inches when every measured view of the file uses an imperial scale.
  const unitSystemOf = (pageScales: { system?: string | null; mmPerPt: number | null }[]) => {
    const measured = pageScales.filter((s) => s.mmPerPt);
    return measured.length > 0 && measured.every((s) => s.system === "imperial") ? "imperial" : "metric";
  };
  const setUnits = pdfTakeoff.files.every((f) => unitSystemOf(f.pageScales) === "imperial") ? "imperial" : "metric";

  return (
    <Box>
      <Box sx={{ mb: 3, p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>
        <Typography sx={{ fontWeight: 600, letterSpacing: "-0.01em" }} variant="h5">
          Check the takeoff
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 680, mt: 0.5 }}>
          The AI read your drawings and the software measured them. Check the totals, answer anything listed under
          &ldquo;Needs your input&rdquo;, and compare with your engineer&apos;s figure if you have one.
        </Typography>
        {pdfDirty && (
          <Alert severity="info" sx={{ mt: 2 }}>
            You have unsaved changes. Recalculate to update the quantities.
          </Alert>
        )}
      </Box>

      {failed.map((f) => (
        <Alert key={f.fileName} severity="error" sx={{ mb: 2 }}>
          {f.fileName}: {f.qtoResult.error || "Processing failed"}
        </Alert>
      ))}

      <PdfReviewSummary unitSystem={setUnits} />

      <Divider sx={{ my: 3 }} />

      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2 }}>
        <Button variant="outlined" onClick={() => store.setCurrentStep("stage")} disabled={isProcessing}>
          Back
        </Button>
        <Box sx={{ display: "flex", gap: 2 }}>
          <Button
            variant="outlined"
            onClick={() => manager.recomputePdfTakeoff()}
            disabled={isProcessing || !pdfDirty}
            startIcon={isProcessing ? <CircularProgress size={16} /> : undefined}
          >
            Recalculate
          </Button>
          <Button variant="contained" onClick={manager.confirmPdfReview} disabled={isProcessing}>
            Confirm &amp; view BOQ
          </Button>
        </Box>
      </Box>
    </Box>
  );
};

export default PdfReviewStep;
