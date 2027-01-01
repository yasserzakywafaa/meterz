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
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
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
  ReviewReason,
  SheetRef,
  takeoffConfidence,
  takeoffFacts,
} from "./reviewSummary";
import PartialLabel from "./steel/PartialLabel";

interface PdfReviewSummaryProps {
  unitSystem: UnitSystem;
}

const LEVEL_COLOR = { high: "success", medium: "warning", low: "error" } as const;

const BigNumber = ({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: React.ReactNode }) => (
  <Box sx={{ minWidth: 160 }}>
    <Typography variant="overline" color="textSecondary" sx={{ lineHeight: 1.5 }}>
      {label}
    </Typography>
    <Typography sx={{ fontSize: 36, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>
      {value}{" "}
      <Typography component="span" sx={{ fontSize: 18, fontWeight: 500, color: "text.secondary" }}>
        {unit}
      </Typography>
    </Typography>
    {sub && (
      <Typography variant="caption" color="textSecondary" component="div">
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
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat(2);
  const fmt1 = useNumberFormat(1);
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
  const steel = aggregatedResult?.steel;
  const openSteel = steel?.partial ? steel.open.length : 0;
  const confidence = takeoffConfidence(facts, openSteel);
  const sheetName = (s: SheetRef) => `${t("bulkUpload.review.sheet", { n: s.pageNumber })}${s.title ? ` (${s.title})` : ""}`;
  const reasonOf = (r: ReviewReason) => t(`bulkUpload.review.reason.${r.key}`, { count: r.count, floors: r.floors });
  const heightMm = parseLength(heightText, unitSystem);
  const imperial = unitSystem === "imperial";


  // The few things that need the user, most important first (max 5)
  const needs: React.ReactNode[] = [];
  if (facts.scaleProblems.length) {
    const s = facts.scaleProblems;
    needs.push(
      <NeedRow
        key="scale"
        text={t("bulkUpload.review.scale", {
          sheets: `${s.slice(0, 3).map(sheetName).join(", ")}${s.length > 3 ? ` ${t("bulkUpload.review.andMore", { count: s.length - 3 })}` : ""}`,
        })}
      >
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.scaleViews.slice(0, 6).map((v) => {
            const key = `${v.fileName}#${v.pageIndex}#${v.viewId}`;
            const ratio = parseFloat(scaleText[key] ?? "");
            const ok = Number.isFinite(ratio) && ratio > 0;
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {t("bulkUpload.review.sheet", { n: v.pageNumber })}
                  {v.title ? ` · ${v.title}` : ""}
                </Typography>
                <Typography variant="body2" dir="ltr">1 :</Typography>
                <TextField
                  size="small"
                  value={scaleText[key] ?? ""}
                  label={t("bulkUpload.review.scaleField")}
                  placeholder={v.impliedRatio ? String(v.impliedRatio) : v.ratioUsed ? String(v.ratioUsed) : "100"}
                  onChange={(e) => setScaleText((all) => ({ ...all, [key]: e.target.value }))}
                  disabled={isProcessing}
                  sx={{ width: 100 }}
                />
                <Button
                  size="small"
                  variant="contained"
                  disabled={isProcessing || !ok}
                  onClick={() => manager.editPdfAndRecompute((b) => applyViewScale(b, v, ratio))}
                >
                  {t("bulkUpload.review.apply")}
                </Button>
              </Box>
            );
          })}
        </Stack>
      </NeedRow>,
    );
  }
  if (facts.needsHeight.length) {
    needs.push(
      <NeedRow
        key="height"
        text={t("bulkUpload.review.height", { count: facts.needsHeight.length })}
      >
        <TextField
          size="small"
          label={t("bulkUpload.review.heightField", { unit: imperial ? "ft-in" : "mm" })}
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
          {t("bulkUpload.review.applyAll")}
        </Button>
      </NeedRow>,
    );
  }
  if (facts.aiPlaced.length) {
    needs.push(
      <NeedRow
        key="placed"
        text={t("bulkUpload.review.placed", { count: facts.aiPlaced.length })}
      >
        <Button
          size="small"
          variant="contained"
          disabled={isProcessing}
          onClick={() => manager.editPdfAndRecompute((b) => decideAiPlaced(b, facts.aiPlaced, true))}
        >
          {t("bulkUpload.review.acceptAll")}
        </Button>
        <Button
          size="small"
          variant="outlined"
          color="error"
          disabled={isProcessing}
          onClick={() => manager.editPdfAndRecompute((b) => decideAiPlaced(b, facts.aiPlaced, false))}
        >
          {t("bulkUpload.review.rejectAll")}
        </Button>
      </NeedRow>,
    );
  }
  if (facts.needsSize.length) {
    needs.push(
      <NeedRow key="size" text={t("bulkUpload.review.size", { count: facts.needsSize.length })}>
        <Stack spacing={1} sx={{ width: "100%" }}>
          {facts.needsSizeLabelled.slice(0, 8).map((r) => {
            const key = `${r.fileName}#${r.pageIndex}#${r.polygonId}`;
            const typed = sizeText[key] ?? { w: "", l: "" };
            const w = parseLength(typed.w, unitSystem);
            const l = parseLength(typed.l, unitSystem);
            // the same tag elsewhere gets the same size (footing F1 is F1 on every sheet)
            const sameTag = r.tag ? facts.needsSizeLabelled.filter((o) => o.tag === r.tag) : [r];
            return (
              <Box key={key} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ minWidth: 180 }}>
                  {r.tag || r.elementType} · {t("bulkUpload.review.sheet", { n: r.pageNumber })}
                </Typography>
                {(["w", "l"] as const).map((k) => (
                  <TextField
                    key={k}
                    size="small"
                    label={t(k === "w" ? "bulkUpload.review.widthField" : "bulkUpload.review.lengthField", { unit: imperial ? "ft-in" : "mm" })}
                    value={typed[k]}
                    onChange={(e) => setSizeText((s) => ({ ...s, [key]: { ...typed, [k]: e.target.value } }))}
                    error={!!typed[k].trim() && parseLength(typed[k], unitSystem) == null}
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
                  {sameTag.length > 1 ? t("bulkUpload.review.applyTo", { count: sameTag.length }) : t("bulkUpload.review.apply")}
                </Button>
              </Box>
            );
          })}
          {facts.needsSizeLabelled.length > 8 && (
            <Typography variant="caption" color="textSecondary">
              {t("bulkUpload.review.sizeMore", { count: facts.needsSizeLabelled.length - 8 })}
            </Typography>
          )}
        </Stack>
      </NeedRow>,
    );
  }
  if (facts.aiErrors + facts.aiWarnings > 0) {
    needs.push(
      <NeedRow key="ai" text={t("bulkUpload.review.aiPoints", { count: facts.aiErrors + facts.aiWarnings })} />,
    );
  }
  if (needs.length < 5 && facts.actionWarningSheets.length) {
    const s = facts.actionWarningSheets;
    needs.push(
      <NeedRow key="warn" text={t("bulkUpload.review.sheetNotes", { count: s.length })} />,
    );
  }

  const parseFigure = (v: string): number | null => {
    const n = parseFloat(v.replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const steelDiff = compareFigure(steelT, engineerFigures.steelT);
  const concreteDiff = compareFigure(concreteM3, engineerFigures.concreteM3);
  const reasons = gapReasons(facts, openSteel);
  const bigGap = [steelDiff, concreteDiff].some((d) => d && d.tone !== "success");

  return (
    <Stack spacing={2.5}>
      {/* Totals */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 600, marginInlineEnd: "auto" }}>
            {t("bulkUpload.review.quantities")}
          </Typography>
          <Chip color={LEVEL_COLOR[confidence.level]} label={t(`bulkUpload.review.level.${confidence.level}`)} sx={{ fontWeight: 600 }} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 3, sm: 6 }, mb: 2.5 }}>
          <BigNumber
            label={t("bulkUpload.review.concrete")}
            value={fmt(concreteM3)}
            unit="m³"
            sub={imperial ? `${fmt1(toVolume(concreteM3, "imperial"))} CY` : undefined}
          />
          <BigNumber label={t("bulkUpload.review.steel")} value={fmt(steelT)} unit="t" sub={steel?.partial ? <PartialLabel steel={steel} /> : undefined} />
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
                <Typography variant="body2">{t(`bulkUpload.review.group.${r.label}`)}</Typography>
                <Typography variant="body2" color="textSecondary" sx={{ textAlign: "end" }}>
                  {r.count}
                </Typography>
                <Typography variant="body2" sx={{ textAlign: "end" }}>
                  {fmt1(r.volumeM3)} m³
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
          {t(`bulkUpload.review.levelText.${confidence.level}`)}{" "}
          {confidence.level !== "high" &&
            t("bulkUpload.review.why", {
              reasons: `${confidence.reasons.slice(0, 3).map(reasonOf).join("; ")}${confidence.reasons.length > 3 ? "; …" : ""}`,
            })}
        </Typography>
      </Paper>

      {/* Needs your input */}
      <Paper variant="outlined" sx={{ p: 3, pb: needs.length ? 1.5 : 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
          {t("bulkUpload.review.needs")}
        </Typography>
        {needs.length ? (
          needs.slice(0, 5)
        ) : (
          <Typography variant="body2" color="textSecondary">
            {t("bulkUpload.review.nothing")}
          </Typography>
        )}
      </Paper>

      {/* Compare with the engineer */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          {t("bulkUpload.review.compare")}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
          {t("bulkUpload.review.compareHint")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
          {[
            { key: "steelT" as const, label: t("bulkUpload.review.steelField"), ours: steelT, unit: "t", diff: steelDiff },
            { key: "concreteM3" as const, label: t("bulkUpload.review.concreteField"), ours: concreteM3, unit: "m³", diff: concreteDiff },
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
                    {t("bulkUpload.review.versus", { ours: fmt(row.ours), theirs: fmt(engineerFigures[row.key]!), unit: row.unit })}
                  </Typography>
                </Box>
              ) : null}
            </Box>
          ))}
        </Box>
        {bigGap && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {t("bulkUpload.review.gapTitle")}
            <Box component="ul" sx={{ m: 0, mt: 0.5, paddingInlineStart: 2.5 }}>
              {reasons.map((r) => (
                <li key={r.key}>
                  <Typography variant="body2">{reasonOf(r)}</Typography>
                </li>
              ))}
            </Box>
          </Alert>
        )}
      </Paper>

      <Typography variant="body2" color="textSecondary">
        {t("bulkUpload.review.nextPrices")}
      </Typography>
    </Stack>
  );
};

export default PdfReviewSummary;
