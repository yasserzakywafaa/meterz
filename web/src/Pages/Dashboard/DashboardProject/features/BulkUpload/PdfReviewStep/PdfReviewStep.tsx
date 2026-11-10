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
import { useEffect, useMemo, useState } from "react";
import { previewKey } from "src/shared/types/pdfTakeoff";
import { useBulkUploadContext } from "../store/Provider";
import PdfReviewSummary from "./PdfReviewSummary";
import PdfSheetReview from "./PdfSheetReview";
import { SheetRef, sheetKey, sheetNeedsAction } from "./reviewSummary";

const PdfReviewStep = () => {
  const { store, manager } = useBulkUploadContext();
  const { state } = store;
  const { pdfTakeoff, pdfPreviews, pdfDirty, isProcessing, aggregatedResult, pdfEngineerMode } = state;
  const [showEmpty, setShowEmpty] = useState(false);
  // Sheets the user opened or closed in Engineer mode (others follow "needs action")
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    if (!focus || !pdfEngineerMode) return;
    const el = document.getElementById(`sheet-${focus}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    setFocus(null);
  }, [focus, pdfEngineerMode]);

  const sheets = useMemo(() => {
    if (!pdfTakeoff) return [];
    const list = pdfTakeoff.files.flatMap((file) =>
      file.draft.pages.map((page) => ({ file, page, needsAction: sheetNeedsAction(file, page) })),
    );
    // sheets that need the user first, otherwise drawing order
    return list.map((s, i) => ({ ...s, i })).sort((a, b) => Number(b.needsAction) - Number(a.needsAction) || a.i - b.i);
  }, [pdfTakeoff]);

  if (!pdfTakeoff) return null;

  const failed = aggregatedResult?.fileResults.filter((f) => !f.qtoResult.success) ?? [];
  // Feet-inches when every measured view of the file uses an imperial scale.
  const unitSystemOf = (pageScales: { system?: string | null; mmPerPt: number | null }[]) => {
    const measured = pageScales.filter((s) => s.mmPerPt);
    return measured.length > 0 && measured.every((s) => s.system === "imperial") ? "imperial" : "metric";
  };
  const setUnits = pdfTakeoff.files.every((f) => unitSystemOf(f.pageScales) === "imperial") ? "imperial" : "metric";

  const openSheet = (sheet?: SheetRef) => {
    store.setPdfEngineerMode(true);
    if (sheet) {
      const key = sheetKey(sheet.fileName, sheet.pageIndex);
      setToggled((t) => ({ ...t, [key]: true }));
      setFocus(key);
    }
  };
  const visible = sheets.filter(
    ({ page, needsAction }) =>
      showEmpty || needsAction || page.elements.length > 0 || page.rebarSchedule.length > 0 || (page.reviewIssues?.length ?? 0) > 0,
  );
  const needCount = sheets.filter((s) => s.needsAction).length;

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
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
          <Typography sx={{ fontWeight: 600, letterSpacing: "-0.01em", mr: "auto" }} variant="h5">
            Review AI Takeoff
          </Typography>
          <FormControlLabel
            sx={{ mr: 0 }}
            control={
              <Switch checked={pdfEngineerMode} onChange={(e) => store.setPdfEngineerMode(e.target.checked)} />
            }
            label={<Typography variant="body2" sx={{ fontWeight: 600 }}>Engineer mode</Typography>}
          />
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 680, mt: 0.5 }}>
          {pdfEngineerMode
            ? "Every sheet with the shapes the AI labelled. Quantities are measured from the PDF geometry, not estimated by the AI. Sheets that need you are listed first and open; fix scales, types, thicknesses or heights, accept or reject AI-placed elements (dashed), or draw what is missing. Then recalculate."
            : "The AI read your drawings and the software measured them. Check the totals, fix anything listed under \u201cNeeds your input\u201d, and compare with your engineer's figure if you have one. Switch on Engineer mode to see and edit every sheet."}
        </Typography>
        {pdfEngineerMode && (
          <Box sx={{ mt: 1.5, display: "flex", flexWrap: "wrap", gap: 3 }}>
            <Typography variant="caption" color="text.secondary">
              Concrete: <strong>{aggregatedResult?.totalConcrete.volume_m3 ?? 0} m³</strong>
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Steel: <strong>{aggregatedResult?.totalSteel.weight_tonnes ?? 0} t</strong>
            </Typography>
            <Typography variant="caption" color={needCount ? "warning.main" : "text.secondary"} sx={{ fontWeight: needCount ? 600 : 400 }}>
              {needCount ? `${needCount} sheet(s) need your attention` : "No sheet needs attention"}
            </Typography>
            <Typography variant="caption" color="text.disabled">
              Model: {pdfTakeoff.model}
            </Typography>
          </Box>
        )}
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

      {!pdfEngineerMode && <PdfReviewSummary unitSystem={setUnits} onOpenSheet={openSheet} />}

      {pdfEngineerMode && (
        <>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, mb: 1 }}>
            <FormControlLabel
              sx={{ mr: "auto" }}
              control={<Switch size="small" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />}
              label={<Typography variant="body2">Show sheets without detected elements</Typography>}
            />
            <Button size="small" onClick={() => setToggled(Object.fromEntries(visible.map((s) => [sheetKey(s.file.fileName, s.page.pageIndex), true])))}>
              Open all
            </Button>
            <Button size="small" onClick={() => setToggled(Object.fromEntries(visible.map((s) => [sheetKey(s.file.fileName, s.page.pageIndex), false])))}>
              Close all
            </Button>
          </Box>

          {visible.map(({ file, page, needsAction }) => {
            const key = sheetKey(file.fileName, page.pageIndex);
            const expanded = toggled[key] ?? needsAction;
            return (
              <PdfSheetReview
                key={key}
                fileName={file.fileName}
                page={page}
                preview={pdfPreviews[previewKey(file.fileName, page.pageIndex)]}
                results={file.elements.filter((e) => e.pageIndex === page.pageIndex)}
                scaleResults={file.pageScales.filter((s) => s.pageIndex === page.pageIndex)}
                disabled={isProcessing}
                unitSystem={unitSystemOf(file.pageScales)}
                expanded={expanded}
                needsAction={needsAction}
                onToggle={() => setToggled((t) => ({ ...t, [key]: !expanded }))}
                onChange={(update) =>
                  store.updatePdfDraft(file.fileName, (draft) => ({
                    ...draft,
                    pages: draft.pages.map((p) => (p.pageIndex === page.pageIndex ? update(p) : p)),
                  }))
                }
              />
            );
          })}
        </>
      )}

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
