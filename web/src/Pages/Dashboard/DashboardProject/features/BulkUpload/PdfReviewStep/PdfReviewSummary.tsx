import {
  Alert,
  Box,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { useBulkUploadContext } from "../store/Provider";
import { toVolume, UnitSystem } from "./lengths";
import {
  compareFigure,
  concreteBreakdown,
  gapReasons,
  ReviewReason,
  takeoffConfidence,
  takeoffFacts,
} from "./reviewSummary";
import ConcreteLabel from "../components/ConcreteLabel";
import { roundToTotal } from "src/shared/utils/roundToTotal";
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

const PdfReviewSummary = ({ unitSystem }: PdfReviewSummaryProps) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat(2);
  const fmt1 = useNumberFormat(1);
  const { store } = useBulkUploadContext();
  const { pdfTakeoff, aggregatedResult, referenceFigures } = store.state;
  const facts = useMemo(() => (pdfTakeoff ? takeoffFacts(pdfTakeoff) : null), [pdfTakeoff]);
  const breakdown = useMemo(() => (pdfTakeoff ? concreteBreakdown(pdfTakeoff) : []), [pdfTakeoff]);

  if (!pdfTakeoff || !facts) return null;

  const concreteM3 = aggregatedResult?.totalConcrete.volume_m3 ?? 0;
  const steelT = aggregatedResult?.totalSteel.weight_tonnes ?? 0;
  const steel = aggregatedResult?.steel;
  const openSteel = steel?.partial ? steel.open.length : 0;
  const confidence = takeoffConfidence(facts, openSteel);
  const volumes = roundToTotal(breakdown.map((r) => r.volumeM3), concreteM3);
  const reasonOf = (r: ReviewReason) => t(`bulkUpload.review.reason.${r.key}`, { count: r.count, floors: r.floors });
  const imperial = unitSystem === "imperial";

  const parseFigure = (v: string): number | null => {
    const n = parseFloat(v.replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const steelDiff = compareFigure(steelT, referenceFigures.steelT);
  const concreteDiff = compareFigure(concreteM3, referenceFigures.concreteM3);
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
            sub={
              <>
                {imperial && <div>{`${fmt1(toVolume(concreteM3, "imperial"))} CY`}</div>}
                <ConcreteLabel />
              </>
            }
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
            {breakdown.map((r, i) => (
              <Box key={r.label} sx={{ display: "contents" }}>
                <Typography variant="body2">{t(`bulkUpload.review.group.${r.label}`)}</Typography>
                <Typography variant="body2" color="textSecondary" sx={{ textAlign: "end" }}>
                  {r.count}
                </Typography>
                <Typography variant="body2" sx={{ textAlign: "end" }}>
                  {fmt(volumes[i])} m³
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
          {t(`bulkUpload.review.levelText.${confidence.level}`)}{" "}
          {confidence.level !== "high" &&
            t("bulkUpload.review.why", {
              reasons: confidence.reasons.map(reasonOf).join("; "),
            })}
        </Typography>
      </Paper>

      {/* Compare with another total */}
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
                defaultValue={referenceFigures[row.key] ?? ""}
                inputMode="decimal"
                onChange={(e) => store.setReferenceFigures({ ...referenceFigures, [row.key]: parseFigure(e.target.value) })}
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
                    {t("bulkUpload.review.versus", { ours: fmt(row.ours), theirs: fmt(referenceFigures[row.key]!), unit: row.unit })}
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

    </Stack>
  );
};

export default PdfReviewSummary;
