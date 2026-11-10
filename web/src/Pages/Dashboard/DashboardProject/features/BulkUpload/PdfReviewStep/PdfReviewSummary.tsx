import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useBulkUploadContext } from "../store/Provider";
import { formatLength, parseLength, toVolume, UnitSystem } from "./lengths";
import {
  applyHeight,
  compareFigure,
  concreteBreakdown,
  decideAiPlaced,
  gapReasons,
  SheetRef,
  takeoffConfidence,
  takeoffFacts,
} from "./reviewSummary";

interface PdfReviewSummaryProps {
  unitSystem: UnitSystem;
  /** Switch to Engineer mode with this sheet open (or the first sheet that needs action). */
  onOpenSheet: (sheet?: SheetRef) => void;
}

const LEVEL = {
  high: { label: "High confidence", color: "success" as const, text: "The numbers are ready to compare or price." },
  medium: { label: "Medium confidence", color: "warning" as const, text: "Usable, but check the points below." },
  low: { label: "Low confidence", color: "error" as const, text: "Fix the points below before relying on these numbers." },
};

const sheetName = (s: SheetRef) => `sheet ${s.pageNumber}${s.title ? ` (${s.title})` : ""}`;
const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { maximumFractionDigits: d });

const BigNumber = ({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) => (
  <Box sx={{ minWidth: 160 }}>
    <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.5 }}>
      {label}
    </Typography>
    <Typography sx={{ fontSize: 36, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>
      {value}
      <Typography component="span" sx={{ fontSize: 18, fontWeight: 500, ml: 0.75, color: "text.secondary" }}>
        {unit}
      </Typography>
    </Typography>
    {sub && (
      <Typography variant="caption" color="text.secondary">
        {sub}
      </Typography>
    )}
  </Box>
);

const NeedRow = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <Box
    sx={{
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 1.5,
      py: 1.25,
      borderTop: "1px solid",
      borderColor: "divider",
    }}
  >
    <Typography variant="body2" sx={{ flex: "1 1 280px" }}>
      {text}
    </Typography>
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>{children}</Box>
  </Box>
);

const PdfReviewSummary = ({ unitSystem, onOpenSheet }: PdfReviewSummaryProps) => {
  const { store, manager } = useBulkUploadContext();
  const { pdfTakeoff, aggregatedResult, isProcessing, engineerFigures } = store.state;
  const facts = useMemo(() => (pdfTakeoff ? takeoffFacts(pdfTakeoff) : null), [pdfTakeoff]);
  const breakdown = useMemo(() => (pdfTakeoff ? concreteBreakdown(pdfTakeoff) : []), [pdfTakeoff]);

  // Storey height stated on the drawings, else 3 m
  const statedHeight = useMemo(() => {
    const heights = (pdfTakeoff?.files ?? []).flatMap((f) =>
      f.draft.pages.flatMap((p) => (p.projectData?.storeyHeights ?? []).map((h) => h.heightMm)),
    );
    return heights.find((h) => h > 0) ?? 3000;
  }, [pdfTakeoff]);
  const [heightText, setHeightText] = useState(() => formatLength(statedHeight, unitSystem));

  if (!pdfTakeoff || !facts) return null;

  const concreteM3 = aggregatedResult?.totalConcrete.volume_m3 ?? 0;
  const steelT = aggregatedResult?.totalSteel.weight_tonnes ?? 0;
  const confidence = takeoffConfidence(facts);
  const level = LEVEL[confidence.level];
  const heightMm = parseLength(heightText, unitSystem);
  const imperial = unitSystem === "imperial";

  const firstOf = (refs: { fileName: string; pageIndex: number }[]): SheetRef | undefined => {
    const r = refs[0];
    if (!r) return undefined;
    const page = pdfTakeoff.files.find((f) => f.fileName === r.fileName)?.draft.pages.find((p) => p.pageIndex === r.pageIndex);
    return page ? { fileName: r.fileName, pageIndex: r.pageIndex, pageNumber: page.pageNumber, title: page.title } : undefined;
  };

  // The few things that need the user, most important first (max 5)
  const needs: React.ReactNode[] = [];
  if (facts.scaleProblems.length) {
    const s = facts.scaleProblems;
    needs.push(
      <NeedRow
        key="scale"
        text={`The scale could not be confirmed on ${s.slice(0, 3).map(sheetName).join(", ")}${s.length > 3 ? ` and ${s.length - 3} more` : ""}. Areas on ${s.length === 1 ? "that sheet" : "those sheets"} may be wrong.`}
      >
        <Button size="small" variant="outlined" onClick={() => onOpenSheet(s[0])}>
          Check scale
        </Button>
      </NeedRow>,
    );
  }
  if (facts.needsHeight.length) {
    const kinds = facts.needsHeightTypes.map((t) => `${t}s`).join(" and ") || "columns/walls";
    needs.push(
      <NeedRow
        key="height"
        text={`${facts.needsHeight.length} ${kinds} have no height on the drawings, so they are not counted. Enter the storey height to count them all.`}
      >
        <TextField
          size="small"
          label={imperial ? "Height (ft-in)" : "Height (mm)"}
          value={heightText}
          onChange={(e) => setHeightText(e.target.value)}
          error={!!heightText.trim() && heightMm == null}
          disabled={isProcessing}
          sx={{ width: 130 }}
        />
        <Button
          size="small"
          variant="contained"
          disabled={isProcessing || heightMm == null}
          onClick={() => manager.editPdfAndRecompute((b) => applyHeight(b, facts.needsHeight, heightMm!))}
        >
          Apply to all
        </Button>
      </NeedRow>,
    );
  }
  if (facts.aiPlaced.length) {
    needs.push(
      <NeedRow
        key="placed"
        text={`${facts.aiPlaced.length} element(s) were added by the AI where the drawing had no outline. They are counted; accept them or take them out.`}
      >
        <Button
          size="small"
          variant="contained"
          disabled={isProcessing}
          onClick={() => manager.editPdfAndRecompute((b) => decideAiPlaced(b, facts.aiPlaced, true))}
        >
          Accept all
        </Button>
        <Button
          size="small"
          variant="outlined"
          color="error"
          disabled={isProcessing}
          onClick={() => manager.editPdfAndRecompute((b) => decideAiPlaced(b, facts.aiPlaced, false))}
        >
          Reject all
        </Button>
        <Button size="small" onClick={() => onOpenSheet(firstOf(facts.aiPlaced))}>
          Look at them
        </Button>
      </NeedRow>,
    );
  }
  if (facts.needsSize.length) {
    needs.push(
      <NeedRow key="size" text={`${facts.needsSize.length} element(s) need a width and length before they can be counted.`}>
        <Button size="small" variant="outlined" onClick={() => onOpenSheet(firstOf(facts.needsSize))}>
          Enter sizes
        </Button>
      </NeedRow>,
    );
  }
  if (facts.aiErrors + facts.aiWarnings > 0) {
    needs.push(
      <NeedRow
        key="ai"
        text={`The AI check of the finished takeoff raised ${facts.aiErrors + facts.aiWarnings} point(s)${facts.aiErrors ? `, ${facts.aiErrors} of them possible errors` : ""}.`}
      >
        <Button size="small" variant="outlined" onClick={() => onOpenSheet(facts.aiIssueSheets[0])}>
          Review
        </Button>
      </NeedRow>,
    );
  }
  if (needs.length < 5 && facts.actionWarningSheets.length) {
    const s = facts.actionWarningSheets;
    needs.push(
      <NeedRow key="warn" text={`${s.length === 1 ? "One sheet has a note" : `${s.length} sheets have notes`} that may affect the quantities.`}>
        <Button size="small" variant="outlined" onClick={() => onOpenSheet(s[0])}>
          Open
        </Button>
      </NeedRow>,
    );
  }

  const parseFigure = (v: string): number | null => {
    const n = parseFloat(v.replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const steelDiff = compareFigure(steelT, engineerFigures.steelT);
  const concreteDiff = compareFigure(concreteM3, engineerFigures.concreteM3);
  const reasons = gapReasons(facts);
  const bigGap = [steelDiff, concreteDiff].some((d) => d && d.tone !== "success");

  return (
    <Stack spacing={2.5}>
      {/* Totals */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 600, mr: "auto" }}>
            Quantities from your drawings
          </Typography>
          <Chip color={level.color} label={level.label} sx={{ fontWeight: 600 }} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 3, sm: 6 }, mb: 2.5 }}>
          <BigNumber
            label="Concrete"
            value={fmt(concreteM3, 2)}
            unit="m³"
            sub={imperial ? `${fmt(toVolume(concreteM3, "imperial"), 1)} CY` : undefined}
          />
          <BigNumber label="Reinforcement steel" value={fmt(steelT, 2)} unit="t" />
        </Box>
        {breakdown.length > 0 && (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(110px, auto) auto auto",
              columnGap: 3,
              rowGap: 0.5,
              maxWidth: 420,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {breakdown.map((r) => (
              <Box key={r.label} sx={{ display: "contents" }}>
                <Typography variant="body2">{r.label}</Typography>
                <Typography variant="body2" color="text.secondary" align="right">
                  {r.count}
                </Typography>
                <Typography variant="body2" align="right">
                  {fmt(r.volumeM3, 1)} m³
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          {level.text}
          {confidence.level !== "high" && confidence.reasons.length > 0 && (
            <> Why: {confidence.reasons.slice(0, 3).join("; ")}{confidence.reasons.length > 3 ? "; …" : ""}.</>
          )}
        </Typography>
      </Paper>

      {/* Needs your input */}
      <Paper variant="outlined" sx={{ p: 3, pb: needs.length ? 1.5 : 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
          Needs your input
        </Typography>
        {needs.length ? (
          needs.slice(0, 5)
        ) : (
          <Typography variant="body2" color="text.secondary">
            Nothing needs your input.
          </Typography>
        )}
      </Paper>

      {/* Compare with the engineer */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          Compare with your engineer's figure
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Optional. Type in the totals you were given to see how close this takeoff is.
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
          {[
            { key: "steelT" as const, label: "Steel (t)", ours: steelT, unit: "t", diff: steelDiff, digits: 2 },
            { key: "concreteM3" as const, label: "Concrete (m³)", ours: concreteM3, unit: "m³", diff: concreteDiff, digits: 2 },
          ].map((row) => (
            <Box key={row.key} sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
              <TextField
                size="small"
                label={row.label}
                defaultValue={engineerFigures[row.key] ?? ""}
                inputMode="decimal"
                onChange={(e) => store.setEngineerFigures({ ...engineerFigures, [row.key]: parseFigure(e.target.value) })}
                sx={{ width: 140 }}
              />
              {row.diff ? (
                <Box>
                  <Chip
                    size="small"
                    color={row.diff.tone}
                    label={`${row.diff.pct > 0 ? "+" : ""}${row.diff.pct}%`}
                    sx={{ fontWeight: 700, mr: 1 }}
                  />
                  <Typography component="span" variant="body2" color="text.secondary">
                    ours {fmt(row.ours, row.digits)} vs {fmt(engineerFigures[row.key]!, row.digits)} {row.unit}
                  </Typography>
                </Box>
              ) : null}
            </Box>
          ))}
        </Box>
        {bigGap && (
          <Alert severity="info" sx={{ mt: 2 }}>
            Usual reasons for a gap:
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
              {reasons.map((r) => (
                <li key={r}>
                  <Typography variant="body2">{r}</Typography>
                </li>
              ))}
            </Box>
          </Alert>
        )}
      </Paper>

      <Typography variant="body2" color="text.secondary">
        Next: prices are added in the BOQ step from your project's country and resources.
      </Typography>
    </Stack>
  );
};

export default PdfReviewSummary;
