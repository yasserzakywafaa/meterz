import { Alert, Box, Button, Paper, Typography } from "@mui/material";

import { AggregatedBoqResult, QsCheck } from "src/shared/types/bulkUpload";
import { QtoSummaryEmbedded } from "src/shared/types/boq";
import { useTranslation } from "react-i18next";

interface QtoHeadlineProps {
  summary?: QtoSummaryEmbedded;
  /** The takeoff just measured in this session, for its warnings. */
  lastResult?: AggregatedBoqResult | null;
  onOpenTakeoff?: () => void;
}

const fmt = (n: number | undefined, digits: number) =>
  (n ?? 0).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Collects what the QS should look at: files that failed and the parser's QS checks. */
export const takeoffWarnings = (result?: AggregatedBoqResult | null): string[] => {
  if (!result) return [];
  const out: string[] = [];
  for (const f of result.fileResults) {
    if (!f.qtoResult.success) {
      out.push(`${f.fileName}: ${f.qtoResult.error || "could not be read"}`);
      continue;
    }
    const checks = ((f.qtoResult.metadata as { qs_checks?: QsCheck[] } | undefined)?.qs_checks) ?? [];
    for (const c of checks) if (c.severity !== "info") out.push(c.message);
  }
  return out;
};

/** Headline totals at the top of the BOQ: concrete m³ and steel t, with warnings. */
const QtoHeadline = ({ summary, lastResult, onOpenTakeoff }: QtoHeadlineProps) => {
  const { t } = useTranslation("dashboard");
  if (!summary) return null;
  const warnings = takeoffWarnings(lastResult);

  const card = (label: string, value: string, unit: string) => (
    <Paper
      variant="outlined"
      sx={{ p: 2, flex: "1 1 180px", minWidth: 0, borderRadius: 2 }}
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
        {value}{" "}
        <Typography component="span" variant="h6" sx={{ color: "text.secondary" }}>
          {unit}
        </Typography>
      </Typography>
    </Paper>
  );

  return (
    <Box sx={{ mb: 3 }}>
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
        {card(t("boq.headline.concrete"), fmt(summary.concrete?.volume_m3, 1), "m³")}
        {card(t("boq.headline.steel"), fmt(summary.steel?.weight_tonnes, 2), "t")}
      </Box>
      {warnings.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("boq.headline.warnings", { count: warnings.length })}
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {warnings.slice(0, 3).map((w, i) => (
              <li key={i}>
                <Typography variant="body2">{w}</Typography>
              </li>
            ))}
          </Box>
          {onOpenTakeoff && (
            <Button
              color="inherit"
              size="small"
              variant="outlined"
              onClick={onOpenTakeoff}
              sx={{ mt: 1 }}
            >
              {t("boq.headline.openTakeoff")}
            </Button>
          )}
        </Alert>
      )}
    </Box>
  );
};

export default QtoHeadline;
