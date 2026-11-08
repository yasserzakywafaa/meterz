import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  FormControlLabel,
  Switch,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { previewKey } from "src/shared/types/pdfTakeoff";
import { useBulkUploadContext } from "../store/Provider";
import PdfSheetReview from "./PdfSheetReview";

const PdfReviewStep = () => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;
  const { pdfTakeoff, pdfPreviews, pdfDirty, isProcessing, aggregatedResult } = state;
  const [showEmpty, setShowEmpty] = useState(false);

  if (!pdfTakeoff) return null;

  const failed = aggregatedResult?.fileResults.filter((f) => !f.qtoResult.success) ?? [];
  const allElements = pdfTakeoff.files.flatMap((f) => f.elements.filter((e) => e.included));
  const lowConfidence = allElements.filter((e) => e.confidence === "low").length;
  const defaults = allElements.filter((e) => e.dimensionSource === "default").length;
  const allResults = pdfTakeoff.files.flatMap((f) => f.elements);
  const needsHeight = allResults.filter((e) => e.needs === "height").length;
  const needsSize = allResults.filter((e) => e.needs === "size").length;
  const aiPlaced = pdfTakeoff.files.flatMap((f) => f.draft.pages.flatMap((p) => p.elements.filter((e) => e.source === "ai-placed"))).length;
  const openIssues = pdfTakeoff.files.flatMap((f) => f.draft.pages.flatMap((p) => (p.reviewIssues ?? []).filter((i) => !i.dismissed))).length;
  // Feet-inches when every measured view of the file uses an imperial scale.
  const unitSystemOf = (pageScales: { system?: string | null; mmPerPt: number | null }[]) => {
    const measured = pageScales.filter((s) => s.mmPerPt);
    return measured.length > 0 && measured.every((s) => s.system === "imperial") ? "imperial" : "metric";
  };
  const scaleIssues = pdfTakeoff.files.flatMap((f) =>
    f.pageScales.filter(
      (s) =>
        (s.status === "mismatch" || s.status === "missing") &&
        f.draft.pages.find((p) => p.pageIndex === s.pageIndex)?.elements.some((e) => e.include),
    ),
  ).length;

  return (
    <Box>
      <Box
        sx={{
          mb: 3,
          p: 3,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
        }}
      >
        <Typography sx={{ fontWeight: 600, letterSpacing: "-0.01em" }} variant="h5" gutterBottom>
          Review AI Takeoff
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 680 }}>
          The AI read each sheet and labelled the shapes it found. Quantities are measured from the
          PDF geometry, not estimated by the AI. Check the scale on each sheet, fix any wrong element
          types, fill in missing thicknesses/heights, untick anything that should not be measured, or
          click an unlabelled outline (or draw one) to add it. Elements the drawing had no outline for
          are placed by the AI and shown dashed until you accept them. Columns and walls without a
          height on the drawings are not counted until you enter one. Then recalculate.
        </Typography>

        <Box sx={{ mt: 1.5, display: "flex", flexWrap: "wrap", gap: 3 }}>
          <Typography variant="caption" color="text.secondary">
            Concrete: <strong>{aggregatedResult?.totalConcrete.volume_m3 ?? 0} m³</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Steel: <strong>{aggregatedResult?.totalSteel.weight_tonnes ?? 0} t</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Elements: <strong>{allElements.length}</strong>
          </Typography>
          {lowConfidence > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="warning.main">
              {lowConfidence} low-confidence
            </Typography>
          )}
          {defaults > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="warning.main">
              {defaults} using default thickness/height
            </Typography>
          )}
          {needsHeight + needsSize > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="error.main">
              {needsHeight + needsSize} not counted until you enter a {needsHeight ? "height" : ""}
              {needsHeight && needsSize ? " or " : ""}
              {needsSize ? "size" : ""}
            </Typography>
          )}
          {aiPlaced > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="info.main">
              {aiPlaced} placed by AI (dashed) — accept or reject
            </Typography>
          )}
          {openIssues > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="warning.main">
              {openIssues} AI check issue(s)
            </Typography>
          )}
          {scaleIssues > 0 && (
            <Typography sx={{ fontWeight: 600 }} variant="caption" color="error.main">
              {scaleIssues} sheet(s) with scale problems
            </Typography>
          )}
          <Typography variant="caption" color="text.disabled">
            Model: {pdfTakeoff.model}
          </Typography>
        </Box>
        {pdfDirty && (
          <Alert severity="info" sx={{ mt: 2 }}>
            You have unsaved edits. Recalculate to update the quantities.
          </Alert>
        )}
      </Box>

      {failed.map((f) => (
        <Alert key={f.fileName} severity="error" sx={{ mb: 2 }}>
          {f.fileName}: {f.qtoResult.error || "Processing failed"}
        </Alert>
      ))}

      <FormControlLabel
        sx={{ mb: 1 }}
        control={<Switch size="small" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />}
        label={<Typography variant="body2">Show sheets without detected elements</Typography>}
      />

      {pdfTakeoff.files.map((file) =>
        file.draft.pages
          .filter((p) => showEmpty || p.elements.length > 0 || p.rebarSchedule.length > 0 || (p.reviewIssues?.length ?? 0) > 0)
          .map((page) => (
            <PdfSheetReview
              key={`${file.fileName}#${page.pageIndex}`}
              fileName={file.fileName}
              page={page}
              preview={pdfPreviews[previewKey(file.fileName, page.pageIndex)]}
              results={file.elements.filter((e) => e.pageIndex === page.pageIndex)}
              scaleResults={file.pageScales.filter((s) => s.pageIndex === page.pageIndex)}
              disabled={isProcessing}
              unitSystem={unitSystemOf(file.pageScales)}
              onChange={(update) =>
                store.updatePdfDraft(file.fileName, (draft) => ({
                  ...draft,
                  pages: draft.pages.map((p) => (p.pageIndex === page.pageIndex ? update(p) : p)),
                }))
              }
            />
          )),
      )}

      <Divider sx={{ my: 3 }} />

      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2 }}>
        <Button variant="outlined" onClick={() => store.setCurrentStep("stage")} disabled={isProcessing}>
          Back
        </Button>
        <Box sx={{ display: "flex", gap: 2 }}>
          <Button
            variant="outlined"
            onClick={manager.recomputePdfTakeoff}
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
