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
  applySize,
  applyViewScale,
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
    <Typography variant="overline" color="textSecondary" sx={{ lineHeight: 1.5 }}>
      {label}
    </Typography>
    <Typography sx={{ fontSize: 36, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>
      {value}
      <Typography component="span" sx={{ fontSize: 18, fontWeight: 500, marginInlineStart: 0.75, color: "text.secondary" }}>
        {unit}
      </Typography>
    </Typography>
    {sub && (
      <Typography variant="caption" color="textSecondary">
        {sub}
      </Typography>
    )}
  </Box>
);

const NeedRow = ({ text, children }: { text: string; children?: React.ReactNode }) => (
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

const PdfReviewSummary = ({ unitSystem }: PdfReviewSummaryProps) => {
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
  const [scaleText, setScaleText] = useState<Record<string, string>>({});
  const [sizeText, setSizeText] = useState<Record<string, { w: string; l: string }>>({});

  if (!pdfTakeoff || !facts) return null;

  const concreteM3 = aggregatedResult?.totalConcrete.volume_m3 ?? 0;
  const steelT = aggregatedResult?.totalSteel.weight_tonnes ?? 0;
  const confidence = takeoffConfidence(facts);
  const level = LEVEL[confidence.level];
  const heightMm = parseLength(heightText, unitSystem);
  const imperial = unitSystem === "imperial";


  // The few things that need the user, most important first (max 5)
  const needs: React.ReactNode[] = [];
  if (facts.scaleProblems.length) {
    const s = facts.scaleProblems;
    needs.push(
      <NeedRow
        key="scale"
        text={`The scale could not be confirmed on ${s.slice(0, 3).map(sheetName).join(", ")}${s.length > 3 ? ` and ${s.length - 3} more` : ""}. Areas on ${s.length === 1 ? "that sheet" : "those sheets"} may be wrong: type the scale written under the view.`}
      >
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.scaleViews.slice(0, 6).map((v) => {
            const key = `${v.fileName}#${v.pageIndex}#${v.viewId}`;
            const ratio = parseFloat(scaleText[key] ?? "");
            const ok = Number.isFinite(ratio) && ratio > 0;
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {v.label}
                </Typography>
                <Typography variant="body2">1 :</Typography>
                <TextField
                  size="small"
                  value={scaleText[key] ?? ""}
                  label="Scale"
                  placeholder={v.impliedRatio ? String(v.impliedRatio) : v.ratioUsed ? String(v.ratioUsed) : "100"}
                  onChange={(e) => setScaleText((t) => ({ ...t, [key]: e.target.value }))}
                  disabled={isProcessing}
                  sx={{ width: 100 }}
                />
                <Button
                  size="small"
                  variant="contained"
                  disabled={isProcessing || !ok}
                  onClick={() => manager.editPdfAndRecompute((b) => applyViewScale(b, v, ratio))}
                >
                  Apply
                </Button>
              </Box>
            );
          })}
        </Stack>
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
      </NeedRow>,
    );
  }
  if (facts.needsSize.length) {
    needs.push(
      <NeedRow key="size" text={`${facts.needsSize.length} element(s) need a width and length before they can be counted.`}>
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.needsSizeLabelled.slice(0, 8).map((r) => {
            const key = `${r.fileName}#${r.pageIndex}#${r.polygonId}`;
            const t = sizeText[key] ?? { w: "", l: "" };
            const w = parseLength(t.w, unitSystem);
            const l = parseLength(t.l, unitSystem);
            // the same tag elsewhere gets the same size (footing F1 is F1 on every sheet)
            const sameTag = r.tag ? facts.needsSizeLabelled.filter((o) => o.tag === r.tag) : [r];
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {r.label}
                </Typography>
                {(["w", "l"] as const).map((k) => (
                  <TextField
                    key={k}
                    size="small"
                    label={`${k === "w" ? "Width" : "Length"} (${imperial ? "ft-in" : "mm"})`}
                    value={t[k]}
                    onChange={(e) => setSizeText((s) => ({ ...s, [key]: { ...t, [k]: e.target.value } }))}
                    error={!!t[k].trim() && parseLength(t[k], unitSystem) == null}
                    disabled={isProcessing}
                    sx={{ width: 130 }}
                  />
                ))}
                <Button
                  size="small"
                  variant="contained"
                  disabled={isProcessing || w == null || l == null}
                  onClick={() => manager.editPdfAndRecompute((b) => applySize(b, sameTag, w!, l!))}
                >
                  {sameTag.length > 1 ? `Apply to ${sameTag.length}` : "Apply"}
                </Button>
              </Box>
            );
          })}
          {facts.needsSizeLabelled.length > 8 && (
            <Typography variant="caption" color="textSecondary">
              {facts.needsSizeLabelled.length - 8} more after these are filled in.
            </Typography>
          )}
        </Stack>
      </NeedRow>,
    );
  }
  if (facts.aiErrors + facts.aiWarnings > 0) {
    needs.push(
      <NeedRow
        key="ai"
        text={`The AI check of the finished takeoff raised ${facts.aiErrors + facts.aiWarnings} point(s)${facts.aiErrors ? `, ${facts.aiErrors} of them possible errors` : ""}.`}
      >
      </NeedRow>,
    );
  }
  if (needs.length < 5 && facts.actionWarningSheets.length) {
    const s = facts.actionWarningSheets;
    needs.push(
      <NeedRow key="warn" text={`${s.length === 1 ? "One sheet has a note" : `${s.length} sheets have notes`} that may affect the quantities.`}>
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
          <Typography variant="h6" sx={{ fontWeight: 600, marginInlineEnd: "auto" }}>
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
                <Typography variant="body2" color="textSecondary" align="right">
                  {r.count}
                </Typography>
                <Typography variant="body2" align="right">
                  {fmt(r.volumeM3, 1)} m³
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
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
          <Typography variant="body2" color="textSecondary">
            Nothing needs your input.
          </Typography>
        )}
      </Paper>

      {/* Compare with the engineer */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          Compare with your engineer's figure
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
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
                    sx={{ fontWeight: 700, marginInlineEnd: 1 }}
                  />
                  <Typography component="span" variant="body2" color="textSecondary">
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
            <Box component="ul" sx={{ m: 0, mt: 0.5, paddingInlineStart: 2.5 }}>
              {reasons.map((r) => (
                <li key={r}>
                  <Typography variant="body2">{r}</Typography>
                </li>
              ))}
            </Box>
          </Alert>
        )}
      </Paper>

      <Typography variant="body2" color="textSecondary">
        Next: prices are added in the BOQ step from your project's country and resources.
      </Typography>
    </Stack>
  );
};

export default PdfReviewSummary;
