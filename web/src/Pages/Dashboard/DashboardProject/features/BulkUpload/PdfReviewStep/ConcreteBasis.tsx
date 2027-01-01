import { Box, Chip, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { roundToTotal } from "src/shared/utils/roundToTotal";
import { useBulkUploadContext } from "../store/Provider";
import { byCode } from "../resultFacts";
import { concreteBreakdown, takeoffConfidence, takeoffFacts } from "./reviewSummary";

const LEVEL_COLOR = { high: "success", medium: "warning", low: "error" } as const;

/** The concrete by element, and how sure the takeoff of the drawings is, with the reasons. */
const ConcreteBasis = () => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { pdfTakeoff, aggregatedResult } = useBulkUploadContext().store.state;
  const facts = useMemo(() => pdfTakeoff && takeoffFacts(pdfTakeoff), [pdfTakeoff]);
  const breakdown = useMemo(() => (pdfTakeoff ? concreteBreakdown(pdfTakeoff) : []), [pdfTakeoff]);
  const software = useMemo(() => pdfTakeoff && byCode(pdfTakeoff), [pdfTakeoff]);
  if (!facts) return null;
  const { steel } = aggregatedResult ?? {};
  const confidence = takeoffConfidence(facts, steel?.partial ? steel.open.length : 0);
  const volumes = roundToTotal(breakdown.map((r) => r.volumeM3), aggregatedResult?.totalConcrete.volume_m3 ?? 0);

  return (
    <Box sx={{ mb: 2 }} data-concrete-basis>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mb: 1 }}>
        <Typography variant="h6" component="h4" sx={{ fontWeight: 600 }}>
          {t("bulkUpload.review.concrete")}
        </Typography>
        <Chip size="small" color={LEVEL_COLOR[confidence.level]} label={t(`bulkUpload.review.level.${confidence.level}`)} sx={{ fontWeight: 600 }} />
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(110px, auto) auto auto", columnGap: 3, rowGap: 0.5, maxWidth: 420, fontVariantNumeric: "tabular-nums" }}>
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
      {!!software?.code && (
        <Typography variant="body2" sx={{ mt: 1, maxWidth: "75ch" }} data-by-code={software.code}>
          {t(software.code === software.all ? "bulkUpload.review.byCodeAll" : "bulkUpload.review.byCodeSome", { count: software.code, all: software.all })}
        </Typography>
      )}
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1, maxWidth: "75ch" }}>
        {t(`bulkUpload.review.levelText.${confidence.level}`)}{" "}
        {confidence.level !== "high" && t("bulkUpload.review.why", { reasons: confidence.reasons.map((r) => t(`bulkUpload.review.reason.${r.key}`, { count: r.count, floors: r.floors })).join("; ") })}
      </Typography>
    </Box>
  );
};

export default ConcreteBasis;
